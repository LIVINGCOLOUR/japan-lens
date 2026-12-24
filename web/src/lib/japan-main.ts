import { formatDate } from "./format.ts";
import { JAPAN_MAIN_COUNT, JAPAN_SEARCH_DAYS } from "./rules.ts";

export type JapanMainArticle = { outlet: string; title: string; url: string; published_at: string };

type Checked = { japan_main?: JapanMainArticle[] | null; japan_main_count?: number | null };
export type JapanMainRecord = Checked & { japan_main_checked_at?: string | null; updated_at: string };

/**
 * 日本の主要媒体の報道を確かめた結果。「見つからない（none）」は、検索できたときだけにする。
 * 検索に失敗した出来事には japan_main_count がない。collector/coverage.py の checked と同じにする
 */
export function japanMainState(ev: Checked): "found" | "none" | "unchecked" {
  if (ev.japan_main?.length) return "found";
  return ev.japan_main_count == null ? "unchecked" : "none";
}

/** 日本の主要媒体が報じたかを示す一文。このサイトでいちばん重い文なので、状態と言葉の対応をここで決めてテストする */
export function japanMainText(ev: JapanMainRecord) {
  const state = japanMainState(ev);
  if (state === "unchecked") return "日本の主要媒体の報道は、まだ確かめられていません。";
  if (state === "found") return `日本の主要媒体の報道（${JAPAN_MAIN_COUNT}媒体中${ev.japan_main!.length}媒体で見つかりました）`;
  const at = ev.japan_main_checked_at;
  // 日本の報道は遅れて出ることがあるので、探し直しが終わるまでは途中の結果として書く
  const searching = !!at && Date.parse(at) < Date.parse(ev.updated_at) + JAPAN_SEARCH_DAYS * 86_400_000;
  return `日本の主要媒体では、${searching ? "いまのところ" : ""}報道が見つかっていません${at ? `（${formatDate(at)}に検索）` : ""}`;
}

/** 媒体ごとに、並びの先頭の1件だけにする */
export function onePerOutlet<T extends { outlet: string }>(found: T[]): T[] {
  return found.filter((f, i) => found.findIndex((g) => g.outlet === f.outlet) === i);
}
