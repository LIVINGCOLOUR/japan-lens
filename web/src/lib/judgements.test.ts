// 画面に出す判断のテスト。実行は web/ で `npm test`
import assert from "node:assert/strict";
import { test } from "node:test";
import { canReadWithAI, originalLang } from "./article.ts";
import { splitCountries } from "./countries.ts";
import { formatDate, formatDateTime } from "./format.ts";
import { japanMainState, japanMainText, onePerOutlet } from "./japan-main.ts";
import { toPublic } from "./public.ts";
import { countriesByTone, mainTone } from "./tone.ts";
import type { Article, NewsEvent, Outlet, Tone } from "./types.ts";

const tones = (...list: Tone[]) => list.map((tone) => ({ tone }));

test("国の論調は、いちばん多い論調にする", () => {
  assert.equal(mainTone(tones("crit", "crit", "fav")), "crit");
  assert.equal(mainTone(tones("fav", "none", "none")), "fav");
});

test("同数のときは、どちらかに寄せない", () => {
  assert.equal(mainTone(tones("crit", "fav")), "split");
  assert.equal(mainTone(tones("crit", "neu", "fav", "none")), "split");
});

test("評価できる記事がなければ評価なし", () => {
  assert.equal(mainTone(tones("none")), "none");
  assert.equal(mainTone([]), "none");
});

const outlets = new Map(
  [
    ["nyt", "US", "民間"],
    ["bbc", "GB", "公共放送"],
    ["cna", "SG", "政府系"],
    ["straitstimes", "SG", "民間"],
    ["cgtn", "CN", "国営"],
    ["scmp", "HK", "民間"],
    ["toi", "IN", "民間"],
  ].map(([id, region, ownership]) => [id, { id, region, country_code: region, ownership } as Outlet]),
);
const article = (outlet_id: string, tone: Tone) => ({ outlet_id, tone }) as Article;

test("報じた国を論調ごとにまとめ、国営・政府系の記事は独立した媒体と混ぜない", () => {
  const rows = countriesByTone(
    [
      article("cgtn", "crit"), article("cgtn", "none"), article("cna", "crit"), article("straitstimes", "fav"),
      article("bbc", "neu"), article("nyt", "crit"), article("nyt", "crit"), article("nyt", "neu"), article("nyt", "none"),
      article("scmp", "crit"), article("scmp", "fav"), article("scmp", "none"), article("toi", "none"),
    ],
    outlets,
  );
  // 報じた国は、どの論調でも1つも消えない。n は、その論調の記事の数（米国は4件のうち批判的が2件）
  assert.deepEqual(rows, [
    { tone: "crit", countries: [{ code: "US", n: 2 }] },
    { tone: "fav", countries: [{ code: "SG", n: 1 }] },
    { tone: "neu", countries: [{ code: "GB", n: 1 }] },
    { tone: "split", countries: [{ code: "HK", n: 2 }] },
    { tone: "none", countries: [{ code: "IN", n: 1 }] },
    { tone: "gov", countries: [{ code: "CN", n: 2 }] },
  ]);
});

test("日本の主要媒体は、検索できたときだけ「見つからない」にする", () => {
  const found = [{ outlet: "NHK", title: "t", url: "u", published_at: "2026-12-24T00:00:00Z" }];
  assert.equal(japanMainState({ japan_main: [], japan_main_count: 5 }), "none");
  assert.equal(japanMainState({ japan_main: [], japan_main_count: null }), "unchecked");
  assert.equal(japanMainState({}), "unchecked");
  assert.equal(japanMainState({ japan_main: found }), "found");
});

test("日本の主要媒体の一文は、確かめた結果より強く言わない", () => {
  const ev = { updated_at: "2026-12-18T03:00:00+00:00", japan_main: [], japan_main_checked_at: "2026-12-20T03:00:00+00:00" };
  assert.equal(japanMainText(ev), "日本の主要媒体の報道は、まだ確かめられていません。");
  const none = { ...ev, japan_main_count: 5 };
  assert.equal(japanMainText(none), "日本の主要媒体では、いまのところ報道が見つかっていません（12月20日に検索）");
  const final = { ...none, japan_main_checked_at: "2026-12-22T03:00:00+00:00" };
  assert.equal(japanMainText(final), "日本の主要媒体では、報道が見つかっていません（12月22日に検索）");
  const found = [{ outlet: "NHK", title: "t", url: "u", published_at: ev.updated_at }];
  assert.equal(japanMainText({ ...ev, japan_main: found }), "日本の主要媒体の報道（10媒体中1媒体で見つかりました）");
});

test("ブラウザに渡すとき、確かめた印は残し、収集の途中の情報は除く", () => {
  const stored = {
    id: "e", updated_at: "2026-12-18T03:00:00+00:00", japan_main: [], japan_main_count: 5, search_ja: "日銀 利上げ",
    articles: [{ id: "a", outlet_id: "nyt", url: "https://example.com", tone: "crit", fetched_at: "2026-12-18T04:00:00+00:00" }],
  } as unknown as NewsEvent;
  const ev = toPublic(stored);
  assert.equal(japanMainState(ev), "none");
  assert.equal("search_ja" in ev, false);
  assert.deepEqual(ev.articles, [{ id: "a", outlet_id: "nyt", url: "https://example.com", tone: "crit" }]);
});

test("媒体ごとに先頭の1件を、元の並びのまま残す", () => {
  const rows = [["NHK", 1], ["TBS", 2], ["NHK", 3]].map(([outlet, n]) => ({ outlet: outlet as string, n }));
  assert.deepEqual(onePerOutlet(rows).map((r) => r.n), [1, 2]);
});

test("世界の出来事は、報じた国を、独立した媒体が報じた国と、政府系だけの国に分ける", () => {
  const reporting = ["nyt", "cna", "straitstimes", "cgtn"].map((id) => outlets.get(id)!);
  assert.deepEqual(splitCountries(["CN", "SG", "US", "FR"], reporting), { independent: ["SG", "US"], gov: ["CN"] });
});

test("原文の言語", () => {
  assert.equal(originalLang("동맹국도 반발", "KR"), "ko");
  assert.equal(originalLang("Seoul protests", "KR"), "en");
  assert.equal(originalLang("Japan senkt Mehrwertsteuer", "DE"), "de");
});

test("Google News 経由の記事は、本文を読む予約をさせない", () => {
  assert.equal(canReadWithAI("https://www.bbc.co.uk/news/1"), true);
  assert.equal(canReadWithAI("https://news.google.com/rss/articles/abc"), false);
  assert.equal(canReadWithAI("#sample"), false);
});

test("日時は日本時間で出す", () => {
  assert.equal(formatDateTime("2026-12-23T15:54:00+00:00"), "12/24 00:54");
  assert.equal(formatDate("2026-12-23T15:54:00+00:00"), "12月24日");
});
