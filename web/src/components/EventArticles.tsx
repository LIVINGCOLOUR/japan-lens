"use client";

import { useState } from "react";
import ArticleCard from "@/components/ArticleCard";
import { HeadlineToggle, Segmented, type Headline } from "@/components/Controls";
import { isGovernment } from "@/lib/rules";
import type { Article, Outlet, Tone } from "@/lib/types";

const TONE_RANK: Record<Tone, number> = { crit: 0, neu: 1, fav: 2, none: 3 };

/** 記事の並び順と見出しの言葉。出来事を移っても選び直さなくてよいよう、一覧の側で持つ */
export type CardView = { sort: "tone" | "time"; headline: Headline };

type Tab = "overseas" | "japan";

export default function EventArticles({
  overseas,
  japan,
  outlets,
  region,
  view,
  onView,
}: {
  overseas: Article[];
  japan: Article[];
  outlets: Map<string, Outlet>;
  region: string;
  view: CardView;
  onView: (view: CardView) => void;
}) {
  const [tab, setTab] = useState<Tab>("overseas");
  // 絞り込んだ国の記事を先に、国営・政府系の媒体の記事は独立した媒体のあとに並べる
  const regionRank = (a: Article) => (outlets.get(a.outlet_id)?.region === region ? 0 : 1);
  const govRank = (a: Article) => (isGovernment(outlets.get(a.outlet_id)) ? 1 : 0);
  const order = (x: Article, y: Article) =>
    regionRank(x) - regionRank(y) ||
    govRank(x) - govRank(y) ||
    (view.sort === "tone" ? TONE_RANK[x.tone] - TONE_RANK[y.tone] : 0) ||
    y.published_at.localeCompare(x.published_at);
  const articles = [...(tab === "overseas" ? overseas : japan)].sort(order);
  const tabs = [
    { key: "overseas" as const, label: "海外の報道", n: overseas.length },
    { key: "japan" as const, label: "日本の報道", n: japan.length },
  ];

  return (
    <div>
      <div className="articles-bar">
        <div className="tabs" role="group" aria-label="記事の種類">
          {tabs.map((t) => (
            <button key={t.key} aria-pressed={tab === t.key} onClick={() => setTab(t.key)} disabled={t.n === 0}>
              {t.label} <span>{t.n}</span>
            </button>
          ))}
        </div>
        <Segmented
          label="並び"
          options={[
            { key: "tone", label: "論調順" },
            { key: "time", label: "新しい順" },
          ]}
          value={view.sort}
          onChange={(sort) => onView({ ...view, sort })}
        />
        <HeadlineToggle value={view.headline} onChange={(headline) => onView({ ...view, headline })} />
      </div>
      <div className="cards">
        {articles.map((a) => (
          <ArticleCard key={a.id} article={a} outlet={outlets.get(a.outlet_id)} headline={view.headline} />
        ))}
      </div>
    </div>
  );
}
