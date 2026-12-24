"""収集の流れのテスト。1件の失敗や後回しで残りが止まらないことと、結果が保存されて画面まで届くこと"""

import json
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import Mock, patch

import ai
import main
import world
from store import Leads, Store


def ago(**kw):
    return (datetime.now(timezone.utc) - timedelta(**kw)).isoformat()


class TempDir(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name)


class UnprocessedArticles(TempDir):
    def test_stuck_articles_do_not_block_newer_ones(self):
        store = Store(self.dir / "store.json")
        store.data["articles"] = [{"id": f"a{i}", "processed_at": None, "published_at": ago(hours=9 - i)} for i in range(4)]
        self.assertEqual([a["id"] for a in store.unprocessed_articles(2, skip={"a0", "a1"})], ["a2", "a3"])


class Rejudge(TempDir):
    RESULT = {"title_ja": "t", "fact_ja": "f", "japan_position_ja": "", "japan_basis": "none", "japan_views": [],
              "japan_split": False, "overseas_view_ja": "v", "search_ja": "日銀 利上げ", "articles": []}

    def judged(self, outcomes):
        """出来事を1件ずつ判定し直し、判定できた出来事の id を返す。outcomes は出来事ごとの成否。"""
        store, leads = Store(self.dir / "store.json"), Leads(self.dir / "leads.json")
        for i in range(len(outcomes)):
            store.data["events"].append({"id": f"e{i}", "title_ja": f"出来事{i}", "fact_ja": "", "category": "外交",
                                         "target": "日本の対応", "first_seen": ago(days=1), "updated_at": ago(days=1)})
            store.data["articles"] += [{"id": f"{o}{i}", "outlet_id": o, "event_id": f"e{i}", "relevant": True, "title": "x",
                                        "url": f"https://example.com/{o}{i}", "published_at": ago(days=1)} for o in ("nyt", "bbc")]
        answers = iter(outcomes)

        def rejudge(*_):
            if not next(answers):
                raise ai.AIError("error_max_structured_output_retries")
            return self.RESULT
        with patch.object(ai, "rejudge", rejudge), patch.object(main, "fetch_body", lambda a: ""):
            main.rejudge_events(store, leads)
        return [e["id"] for e in store.data["events"] if e.get("judge_version")]

    def test_one_failure_does_not_stop_the_rest(self):
        self.assertEqual(self.judged([True, False, True, False, True]), ["e0", "e2", "e4"])

    def test_stops_when_ai_is_unavailable(self):
        self.assertEqual(self.judged([False, False, True]), [])


LAST_TIME = "2026-01-01T00:00:00+00:00"


def one_result(query, *_):
    """朝日新聞だけが報じていたことにする"""
    rows = [{"link": "https://news.google.com/a", "title": "日銀が利上げ", "source": "https://www.asahi.com",
             "published": datetime.now(timezone.utc)}]
    return (rows if "site:asahi.com" in query else []), None


@patch.object(main.coverage, "google_news", one_result)
@patch.object(main.coverage.time, "sleep", lambda _: None)
@patch.object(ai, "confirm_japan_coverage", lambda ev, candidates: [c["id"] for c in candidates])
class CoverageIsSaved(TempDir):
    def test_japan_page(self):
        store = Store(self.dir / "store.json")
        store.data["events"].append({"id": "e", "title_ja": "t", "fact_ja": "", "category": "外交", "target": "日本の対応",
                                     "search_ja": "日銀 利上げ", "first_seen": ago(days=1), "updated_at": ago(days=1)})
        store.data["articles"] += [{"id": o, "outlet_id": o, "event_id": "e", "relevant": True, "title": "x", "url": o,
                                    "published_at": ago(days=1)} for o in ("nyt", "bbc")]
        main.check_japan_coverage(store)
        event = Store(self.dir / "store.json").data["events"][0]
        self.assertEqual(([f["outlet"] for f in event["japan_main"]], event["japan_main_count"]), (["朝日新聞"], 2))

    def test_world_page(self):
        ws = world.WorldStore(self.dir / "world.json")
        story = {"id": "s", "title_ja": "t", "fact_ja": "", "search_ja": "米中 休戦", "first_seen": ago(days=1), "updated_at": ago(days=1)}
        ws.stories.append(story)
        world.check_japan(ws, [(story, {}, "2026-12-24")])
        saved = world.WorldStore(self.dir / "world.json").stories[0]
        self.assertEqual([f["outlet"] for f in saved["japan_main"]], ["朝日新聞"])


class World(TempDir):
    RESULT = {"title_ja": "t", "fact_ja": "f", "country_views": [], "difference_ja": "d", "japan_view_ja": "日本は…",
              "search_ja": "", "place_countries": ["us"], "articles": []}

    def store(self, *stories):
        ws = world.WorldStore(self.dir / "world.json")
        for i, s in enumerate(stories):
            ws.stories.append({"id": f"s{i}", "title_ja": f"出来事{i}", "category": "外交", "search_ja": "米中 休戦",
                               "compared_count": 0, "first_seen": ago(days=1), "updated_at": ago(days=1), **s})
            ws.articles.extend({"id": f"{o}{i}", "outlet_id": o, "story_id": f"s{i}", "title": "x", "url": f"{o}{i}",
                                "published_at": ago(days=1)} for o in ("nyt", "bbc", "scmp"))
        return ws, world.select(ws)

    def test_never_compared_stories_go_first(self):
        ws, chosen = self.store({"compared_count": 1}, {"compared_count": 0}, {"compared_count": 1})
        order = []
        with patch.object(ai, "compare_world", lambda story, *_: (order.append(story["id"]), self.RESULT)[1]):
            world.compare(ws, chosen)
        self.assertEqual(order[0], "s1")
        self.assertEqual(sorted(order), ["s0", "s1", "s2"])

    def test_one_failed_comparison_does_not_stop_the_rest(self):
        ws, chosen = self.store({}, {}, {}, {}, {})
        answers = iter([True, False, True, False, True])

        def compare_world(*_):
            if not next(answers):
                raise ai.AIError("error_max_structured_output_retries")
            return self.RESULT
        with patch.object(ai, "compare_world", compare_world):
            world.compare(ws, chosen)
        self.assertEqual(sum(1 for s in ws.stories if s["compared_count"]), 3)

    def test_compares_again_when_japanese_reports_turn_up_later(self):
        found = [{"outlet": "NHK", "title": "x", "url": "u", "published_at": ago(days=1)}]
        self.assertFalse(world.needs_compare({"compared_count": 3, "japan_main": []}, 3))
        self.assertTrue(world.needs_compare({"compared_count": 3, "japan_main": found, "japan_view_ja": ""}, 3))
        self.assertFalse(world.needs_compare({"compared_count": 3, "japan_main": found, "japan_view_ja": "日本は…"}, 3))

    def run_world(self, clustered):
        """world.run を通信なしで動かし、呼ばれた順と、書き出した「最終更新」を返す"""
        ws = world.WorldStore(self.dir / "world.json")
        ws.data["updated_at"] = LAST_TIME
        steps = Mock()
        steps.cluster.return_value = clustered
        with patch.multiple(world, WorldStore=lambda: ws, PUBLIC_PATH=self.dir / "public.json", collect=steps.collect,
                            cluster=steps.cluster, check_japan=steps.check_japan, compare=steps.compare):
            world.run()
        updated = json.loads((self.dir / "public.json").read_text(encoding="utf-8"))["generated_at"]
        return [c[0] for c in steps.mock_calls], updated

    def test_japanese_reports_are_checked_before_comparing(self):
        order, updated = self.run_world(clustered=True)
        self.assertEqual(order, ["collect", "cluster", "check_japan", "compare"])
        self.assertGreater(updated, ago(minutes=1))

    def test_last_update_does_not_move_when_ai_is_unavailable(self):
        self.assertEqual(self.run_world(clustered=False), (["collect", "cluster"], LAST_TIME))

    def test_old_failed_search_is_not_exported_as_not_found(self):
        # 以前は、検索に失敗しても空の結果と日時を記録していた
        ws, chosen = self.store({"japan_main": [], "japan_main_checked_at": ago(days=1)},
                                {"japan_main": [], "japan_main_checked_at": ago(days=1), "japan_main_count": 3})
        with patch.object(world, "PUBLIC_PATH", self.dir / "public.json"):
            world.export(ws, chosen)
        stories = {s["id"]: s for s in json.loads((self.dir / "public.json").read_text(encoding="utf-8"))["stories"]}
        self.assertIsNone(stories["s0"]["japan_main_checked_at"])
        self.assertIsNotNone(stories["s1"]["japan_main_checked_at"])

    def test_failed_search_is_not_exported_as_not_found(self):
        ws, chosen = self.store({})
        with patch.object(world.coverage, "google_news", lambda *_: ([], "HTTP 429")), \
                patch.object(world.coverage.time, "sleep", lambda _: None), \
                patch.object(ai, "compare_world", lambda *_: self.RESULT), \
                patch.object(world, "PUBLIC_PATH", self.dir / "public.json"):
            world.check_japan(ws, chosen)
            world.compare(ws, chosen)
            world.export(ws, chosen)
        story = json.loads((self.dir / "public.json").read_text(encoding="utf-8"))["stories"][0]
        self.assertEqual(story["difference_ja"], "d")  # 各国の比較は、検索に失敗しても載せる
        self.assertIsNone(story["japan_main_count"])
        self.assertEqual(story["japan_view_ja"], "")


if __name__ == "__main__":
    unittest.main()
