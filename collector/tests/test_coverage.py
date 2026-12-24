"""日本の主要媒体の確認のテスト。「見つからない」と記録してよいのは、検索も AI の確認もできて、記事がなかったときだけ"""

import unittest
from unittest.mock import patch

import ai
import coverage

EVENT = {"title_ja": "日銀が利上げ", "fact_ja": "", "search_ja": "日銀 利上げ 31年ぶり",
         "first_seen": "2026-12-18T03:00:00+00:00", "updated_at": "2026-12-19T03:00:00+00:00"}
NHK = {"outlet": "NHK", "title": "日銀が利上げ", "url": "https://news.google.com/a", "published_at": "2026-12-18T04:00:00+00:00"}
ALL = [{**NHK, "outlet": o["name"]} for o in coverage.JAPAN_MAIN_OUTLETS]


def result(found, at, n=2):
    return {**EVENT, "japan_main": found, "japan_main_count": n, "japan_main_checked_at": at}


class NeedsCheck(unittest.TestCase):
    def test_never_checked(self):
        self.assertTrue(coverage.needs_check(EVENT, 2))

    def test_waits_for_search_words(self):
        for words in (None, "", " "):
            self.assertFalse(coverage.needs_check({**EVENT, "search_ja": words}, 2))

    def test_empty_result_without_count_is_a_failed_search(self):
        # 以前は、検索に失敗しても空の結果と日時を記録していた
        old = {**EVENT, "japan_main": [], "japan_main_checked_at": "2026-12-30T00:00:00+00:00"}
        self.assertFalse(coverage.checked(old))
        self.assertTrue(coverage.needs_check(old, 2))

    def test_not_found_is_checked_again_until_the_window_ends(self):
        self.assertTrue(coverage.needs_check(result([], "2026-12-20T00:00:00+00:00"), 2))
        self.assertFalse(coverage.needs_check(result([], "2026-12-23T04:00:00+00:00"), 2))

    def test_found_is_checked_again_only_for_new_articles(self):
        self.assertFalse(coverage.needs_check(result([NHK], "2026-12-19T04:00:00+00:00"), 2))
        self.assertTrue(coverage.needs_check(result([NHK], "2026-12-19T04:00:00+00:00"), 3))
        self.assertFalse(coverage.needs_check(result(ALL, "2026-12-19T04:00:00+00:00"), 3))


class Query(unittest.TestCase):
    def test_only_the_first_word_is_required(self):
        self.assertEqual(coverage.build_query(EVENT, "asahi.com"),
                         "日銀 (利上げ OR 31年ぶり) site:asahi.com after:2026-12-16 before:2026-12-23")

    def test_single_word(self):
        self.assertTrue(coverage.build_query({**EVENT, "search_ja": "台風"}, "asahi.com").startswith("台風 site:"))


@patch.object(coverage.time, "sleep", lambda _: None)
class CheckAll(unittest.TestCase):
    def run_check(self, events, google, confirm=lambda ev, candidates: [c["id"] for c in candidates], **options):
        saved = []
        with patch.object(coverage, "google_news", google), patch.object(ai, "confirm_japan_coverage", confirm):
            done = coverage.check_all([(e, 2) for e in events], lambda ev, r: saved.append({**r, "event": ev}), **options)
        return done, saved

    @staticmethod
    def entry(domain, title="日銀が利上げ"):
        import datetime as dt
        return {"link": f"https://news.google.com/{domain}", "title": title, "source": f"https://www.{domain}",
                "published": dt.datetime(2026, 12, 18, tzinfo=dt.timezone.utc)}

    def test_failed_search_records_nothing(self):
        done, saved = self.run_check([EVENT], lambda *_: ([], "HTTP 429"))
        self.assertEqual((done, saved), (0, []))

    def test_one_failure_is_retried(self):
        answers = iter([([], "HTTP 429")] + [([], None)] * 10)
        done, saved = self.run_check([EVENT], lambda *_: next(answers))
        self.assertEqual((done, saved[0]["japan_main"], saved[0]["japan_main_count"]), (1, [], 2))

    def test_stops_asking_when_refused_repeatedly(self):
        calls = []
        self.run_check([EVENT] * 20, lambda *a: (calls.append(a), ([], "HTTP 429"))[1])
        self.assertEqual(len(calls), coverage.MAX_FAILURES * 2)

    def test_scattered_failures_do_not_stop_the_rest(self):
        events = [{**EVENT, "search_ja": w} for w in ["断られる語", "日銀"] * coverage.MAX_FAILURES]
        done, _ = self.run_check(events, lambda q, *_: ([], "HTTP 429" if q.startswith("断られる語") else None))
        self.assertEqual(done, coverage.MAX_FAILURES)

    def test_ai_failure_records_nothing(self):
        def broken(*_):
            raise ai.AIError("limit")
        self.assertEqual(self.run_check([EVENT], lambda *_: ([self.entry("asahi.com")], None), broken), (0, []))

    def test_keeps_outlets_found_before_and_searches_only_the_rest(self):
        asked = []
        def google(query, *_):
            asked.append(query)
            return [self.entry("asahi.com")], None
        _, saved = self.run_check([result([NHK], "2026-12-19T04:00:00+00:00")], google)
        self.assertEqual([f["outlet"] for f in saved[0]["japan_main"]], ["NHK", "朝日新聞"])
        self.assertEqual(len(asked), 9)
        self.assertFalse(any("news.web.nhk" in q for q in asked))

    def test_never_checked_events_go_first(self):
        checked = result([], "2026-12-20T00:00:00+00:00")
        _, saved = self.run_check([checked, EVENT, checked], lambda *_: ([], None), limit=1)
        self.assertEqual([r["event"] for r in saved], [EVENT])

    def test_finds_an_article_listed_far_down(self):
        # NHK の検索で、正しい記事が11番目だったことがある（2026-12-24）
        rows = [self.entry("asahi.com", "別の話題")] * 10 + [self.entry("asahi.com")]
        _, saved = self.run_check([EVENT], lambda q, *_: (rows if "site:asahi.com" in q else [], None),
                                  lambda ev, candidates: [c["id"] for c in candidates if c["title"] == "日銀が利上げ"])
        self.assertEqual([f["outlet"] for f in saved[0]["japan_main"]], ["朝日新聞"])

    def test_only_made_up_ids_is_a_failure(self):
        self.assertEqual(self.run_check([EVENT], lambda *_: ([self.entry("asahi.com")], None), lambda *_: ["x1"]), (0, []))

    def test_ids_the_ai_made_up_are_ignored(self):
        _, saved = self.run_check([EVENT], lambda *_: ([self.entry("asahi.com")], None), lambda *_: ["c0", "c99", "c0"])
        self.assertEqual([f["outlet"] for f in saved[0]["japan_main"]], ["朝日新聞"])


class Confirm(unittest.TestCase):
    def test_every_candidate_reaches_the_ai(self):
        asked = []
        with patch.object(ai, "_run", lambda system, schema, prompt: (asked.append(prompt), {"matches": ["c0", 3]})[1]):
            ids = ai.confirm_japan_coverage(EVENT, [{"id": "c0", **NHK}, {"id": "c1", **NHK, "outlet": "TBS"}])
        self.assertEqual(ids, ["c0"])
        self.assertIn("c0|NHK|2026-12-18|日銀が利上げ\nc1|TBS|2026-12-18|日銀が利上げ", asked[0])


if __name__ == "__main__":
    unittest.main()
