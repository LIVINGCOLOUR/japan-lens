"use client";

import { useMemo, useState } from "react";
import { ChipRow, type Headline } from "@/components/Controls";
import WorldStoryCard from "@/components/WorldStoryCard";
import type { WorldFeed } from "@/lib/world";

const AREA_ORDER = ["米州", "欧州", "中東・アフリカ", "アジア", "オセアニア"];
const DAY = new Intl.DateTimeFormat("ja-JP", { month: "long", day: "numeric", weekday: "short", timeZone: "UTC" });

function dayLabel(day: string) {
  return DAY.format(new Date(`${day}T00:00:00Z`));
}

export default function WorldView({ feed }: { feed: WorldFeed }) {
  const [category, setCategory] = useState("all");
  const [headline, setHeadline] = useState<Headline>("ja");
  const outlets = useMemo(() => new Map(feed.outlets.map((o) => [o.id, o])), [feed.outlets]);
  const flags = useMemo(() => new Map(feed.outlets.map((o) => [o.country_code, o.flag])), [feed.outlets]);
  // 対象にしている国を、地域圏ごとにまとめて並べる
  const countries = useMemo(() => {
    const area = (c: string) => AREA_ORDER.indexOf(feed.areas[c] ?? "");
    return [...new Set(feed.outlets.map((o) => o.country_code))].sort((a, b) => area(a) - area(b));
  }, [feed.outlets, feed.areas]);
  const categories = [...new Set(feed.stories.map((s) => s.category))].map((c) => ({
    key: c,
    label: c,
    count: feed.stories.filter((s) => s.category === c).length,
  }));
  const stories = feed.stories.filter((s) => category === "all" || s.category === category);
  const days = [...new Set(stories.map((s) => s.day))];
  const { rules } = feed;

  return (
    <>
      <div className="world-intro">
        <p>
          日本の報道は、世界の出来事の伝え方にも偏りがありえます。日本以外の出来事を各国の媒体がどう伝えたかを並べ、日本の主要媒体の見出しとも比べます。
        </p>
        <details className="more">
          <summary>載せる出来事の選び方</summary>
          <p className="more-body">
            国営・政府系ではない媒体が{rules.min_countries}か国以上で報じ、{rules.min_areas}つ以上の地域圏（米州・欧州・中東とアフリカ・アジア・オセアニア）にまたがった出来事だけを、報じた国の多い順に1日{rules.per_day}件まで、直近{rules.days}日分載せています。スポーツ・芸能と、日本が主な対象の出来事（「日本はどう報じられたか」で扱います）は除いています。
          </p>
        </details>
      </div>

      <div className="controls">
        <ChipRow
          label="分野"
          options={[{ key: "all", label: "すべての分野", count: feed.stories.length }, ...categories]}
          value={category}
          onChange={setCategory}
        />
      </div>

      <main className="events">
        {stories.length === 0 && (
          <p className="empty">
            まだ掲載できる出来事がありません。{rules.min_countries}か国以上・{rules.min_areas}つ以上の地域圏の媒体が報じた出来事を掲載します。
          </p>
        )}
        {days.map((day) => (
          <div key={day} className="world-day">
            <h2 className="world-day-ttl">{dayLabel(day)}</h2>
            {stories
              .filter((s) => s.day === day)
              .map((s) => (
                <WorldStoryCard
                  key={s.id}
                  story={s}
                  outlets={outlets}
                  flags={flags}
                  countries={countries}
                  headline={headline}
                  onHeadline={setHeadline}
                />
              ))}
          </div>
        ))}
      </main>
    </>
  );
}
