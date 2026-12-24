"""フィードの読み取りのテスト。実行は collector/ で `.venv/bin/python -m unittest`"""

import io
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import feedparser

import fetch
from outlets import WORLD_OUTLETS

NOW = datetime(2026, 12, 24, 8, 10, tzinfo=timezone.utc)


def entries(*times):
    return [{"published": datetime.fromisoformat(t)} for t in times]


def published(rows):
    return [e["published"].astimezone(timezone.utc).strftime("%d %H:%M") for e in rows]


class FixClock(unittest.TestCase):
    def test_global_times(self):
        # 2026-12-24 のサイトマップの時刻と、記事ページの表示（北京時間）を UTC にしたもの
        rows = entries("2026-12-24T06:34:04+08:00", "2026-12-24T01:22:20+08:00", "2026-12-24T12:54:17+08:00",
                       "2026-12-23T11:57:44+08:00", "2026-12-23T03:34:13+08:00", "2026-12-23T12:23:22+08:00",
                       "2026-12-23T08:48:17+08:00")
        fetch.fix_clock(rows, "utc_12h", NOW)
        self.assertEqual(published(rows), ["24 06:34", "24 01:22", "24 00:54", "23 23:57", "23 15:34", "23 12:23",
                                           "23 08:48"])

    def test_global_times_fixed_at_source(self):
        # 配信元が24時間表記に直したら、書いてあるとおりに読む
        rows = entries("2026-12-24T14:34:04+08:00", "2026-12-24T09:22:20+08:00")
        fetch.fix_clock(rows, "utc_12h", NOW)
        self.assertEqual(published(rows), ["24 06:34", "24 01:22"])

    def test_global_times_is_never_in_the_future(self):
        rows = entries("2026-12-24T07:00:00+08:00")  # 10時間半、新しい記事がなかったとき
        fetch.fix_clock(rows, "utc_12h", datetime(2026, 12, 24, 17, 30, tzinfo=timezone.utc))
        self.assertEqual(published(rows), ["24 07:00"])

    def test_global_times_slightly_out_of_order(self):
        # 並びが数分だけ前後しても、そこから先の記事を12時間ずらさない
        rows = entries("2026-12-24T03:34:00+08:00", "2026-12-24T03:40:00+08:00", "2026-12-24T03:20:00+08:00")
        fetch.fix_clock(rows, "utc_12h", datetime(2026, 12, 24, 16, 0, tzinfo=timezone.utc))
        self.assertEqual(published(rows), ["24 15:34", "24 15:40", "24 15:20"])

    def test_cgtn(self):
        rows = entries("2026-12-24T15:59+00:00")
        fetch.fix_clock(rows, "china_as_utc", NOW)
        self.assertEqual(published(rows), ["24 07:59"])

    def test_other_outlets_are_untouched(self):
        rows = entries("2026-12-24T06:34:04+08:00")
        fetch.fix_clock(rows, None, NOW)
        self.assertEqual(published(rows), ["23 22:34"])


class FetchFeeds(unittest.TestCase):
    def fetch(self, *ages, url="https://example.com/News-SITEMAP.xml"):
        now = datetime.now(timezone.utc)
        rows = [{"link": f"https://example.com/{i}", "title": f"title {i}", "published": now - a}
                for i, a in enumerate(ages)]
        with patch.object(fetch, "_parse_news_sitemap", return_value=(rows, None)):
            return fetch.fetch_feeds({"id": "x"}, [url], japan_only=False)[0]

    def test_sitemap_is_recognised_in_any_case(self):
        self.assertEqual(len(self.fetch(timedelta(hours=1))), 1)

    def test_future_dates(self):
        found = self.fetch(timedelta(hours=1), timedelta(hours=-5), timedelta(days=-30))
        self.assertEqual([a["url"][-1] for a in found], ["0", "1"])  # ずっと先の日付（催しの告知）は入れない
        self.assertLessEqual(found[1]["published_at"], datetime.now(timezone.utc).isoformat())


class SitemapClock(unittest.TestCase):
    """時刻のずれる2つの媒体が、outlets.py の設定から取り込みまで、つながっているか"""

    def fetch(self, outlet_id, written):
        outlet = next(o for o in WORLD_OUTLETS if o["id"] == outlet_id)
        sitemap = next(u for u in outlet["world_feeds"] if "sitemap" in u.lower())
        xml = (f"<url><loc>https://example.com/a</loc><news:title>t</news:title>"
               f"<news:publication_date>{written}</news:publication_date></url>").encode()
        with patch.object(fetch.urllib.request, "urlopen", return_value=io.BytesIO(xml)):
            rows, errors = fetch.fetch_feeds(outlet, [sitemap], japan_only=False)
        self.assertEqual(errors, [])
        return datetime.fromisoformat(rows[0]["published_at"])

    def test_cgtn(self):
        actual = datetime.now(timezone.utc).replace(second=0, microsecond=0) - timedelta(hours=1)
        written = (actual + timedelta(hours=8)).strftime("%Y-%m-%dT%H:%M+00:00")
        self.assertEqual(self.fetch("cgtn", written), actual)

    def test_global_times(self):
        actual = datetime.now(timezone.utc).replace(second=0, microsecond=0) - timedelta(hours=1)
        written = actual.strftime("%Y-%m-%dT%I:%M:%S+08:00")
        self.assertEqual(self.fetch("globaltimes", written), actual)


class GoogleNews(unittest.TestCase):
    RSS = '<?xml version="1.0"?><rss version="2.0"><channel><title>x</title>{}</channel></rss>'

    def search(self, body, status=200):
        feed = feedparser.parse(body)
        feed["status"] = status
        with patch.object(feedparser, "parse", return_value=feed):
            return fetch.google_news("日銀")

    def test_refused_is_an_error_not_zero_results(self):
        self.assertTrue(self.search(self.RSS.format(""), status=429)[1])
        for body in ("", "<html><body>Sorry</body></html>", "<html><p>Sorry<br></html>", '<?xml version="1.0"?><error/>'):
            self.assertEqual(self.search(body)[0], [])
            self.assertTrue(self.search(body)[1], body)

    def test_zero_results(self):
        self.assertEqual(self.search(self.RSS.format("")), ([], None))

    def test_results(self):
        item = ('<item><title>日銀が利上げ - NHK</title><link>https://news.google.com/a</link>'
                '<source url="https://news.web.nhk">NHK</source></item>')
        rows, err = self.search(self.RSS.format(item))
        self.assertIsNone(err)
        self.assertEqual((rows[0]["title"], rows[0]["source"]), ("日銀が利上げ", "https://news.web.nhk"))


if __name__ == "__main__":
    unittest.main()
