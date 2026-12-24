import { isGovernment } from "./rules.ts";
import type { Article, Outlet, Tone } from "./types.ts";

/** 国ごとの論調。split = 同数で決められない、gov = 国営・政府系の媒体だけが報じた（論調は別に示す） */
export type CountryTone = Tone | "split" | "gov";

export const TONE_LABEL: Record<CountryTone, string> = {
  crit: "批判的",
  neu: "中立",
  fav: "好意的",
  none: "評価なし",
  split: "分かれている",
  gov: "政府系のみ",
};

const ORDER: CountryTone[] = ["crit", "fav", "neu", "split", "none", "gov"];

/** 記事の中でいちばん多い論調。「評価なし」は数えず、同数ならどちらかに寄せずに split にする */
export function mainTone(articles: Pick<Article, "tone">[]): Exclude<CountryTone, "gov"> {
  const count = (t: Tone) => articles.filter((a) => a.tone === t).length;
  const tones = (["crit", "neu", "fav"] as const).map((tone) => ({ tone, n: count(tone) }));
  const max = Math.max(...tones.map((t) => t.n));
  if (max === 0) return "none";
  const top = tones.filter((t) => t.n === max);
  return top.length === 1 ? top[0].tone : "split";
}

/**
 * 報じた国を論調ごとにまとめる。独立した媒体がある国は、その記事だけで決める。
 * n は、その論調の記事の数（1件だけで決まる国もあるので、画面で言葉に添える）。split では論調のある記事、gov では全部の記事の数
 */
export function countriesByTone(articles: Article[], outlets: Map<string, Outlet>) {
  const byCountry = new Map<string, Article[]>();
  for (const a of articles) {
    const country = outlets.get(a.outlet_id)?.region;
    if (country) byCountry.set(country, [...(byCountry.get(country) ?? []), a]);
  }
  const rows = new Map<CountryTone, { code: string; n: number }[]>();
  for (const [code, list] of byCountry) {
    const independent = list.filter((a) => !isGovernment(outlets.get(a.outlet_id)));
    const tone = independent.length ? mainTone(independent) : "gov";
    const n = independent.filter((a) => (tone === "split" ? a.tone !== "none" : a.tone === tone)).length || list.length;
    rows.set(tone, [...(rows.get(tone) ?? []), { code, n }]);
  }
  return ORDER.filter((t) => rows.has(t)).map((tone) => ({ tone, countries: rows.get(tone)! }));
}
