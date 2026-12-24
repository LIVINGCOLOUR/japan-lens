"use client";

import { useMemo, useState } from "react";
import { ChipRow } from "@/components/Controls";
import { countryName } from "@/components/Countries";
import type { CardView } from "@/components/EventArticles";
import EventCard, { type EventItem } from "@/components/EventCard";
import { japanMainState } from "@/lib/japan-main";
import { MIN_OUTLETS } from "@/lib/rules";
import type { Feed, NewsEvent, Outlet } from "@/lib/types";

function toItem(ev: NewsEvent, outlets: Map<string, Outlet>): EventItem {
  const isJapan = (id: string) => outlets.get(id)?.side === "japan";
  const overseas = ev.articles.filter((a) => !isJapan(a.outlet_id));
  return {
    ev,
    overseas,
    japan: ev.articles.filter((a) => isJapan(a.outlet_id)),
    reported: new Set(overseas.flatMap((a) => outlets.get(a.outlet_id)?.region ?? [])),
    outletCount: new Set(overseas.map((a) => a.outlet_id)).size,
  };
}

// 出来事の一部だけに絞る条件。当てはまる出来事がないときは出さない
const SPECIAL = {
  missing: {
    label: "日本の主要媒体で見つからない",
    test: (i: EventItem) => japanMainState(i.ev) === "none",
  },
  single: {
    label: "記事が1か国だけ",
    test: (i: EventItem) => i.reported.size === 1,
  },
};
type Special = keyof typeof SPECIAL;

export default function FeedView({ feed }: { feed: Feed }) {
  const [region, setRegion] = useState("all");
  const [special, setSpecial] = useState<Special | null>(null);
  const [view, setView] = useState<CardView>({ sort: "tone", headline: "ja" });

  const outlets = useMemo(() => new Map(feed.outlets.map((o) => [o.id, o])), [feed.outlets]);
  const items = useMemo(() => feed.events.map((ev) => toItem(ev, outlets)), [feed.events, outlets]);
  // 国の並びは、記事のある出来事が多い順。絞り込んでも並びは変えない
  const regions = useMemo(() => {
    const count = (c: string) => items.filter((i) => i.reported.has(c)).length;
    return [...new Set(items.flatMap((i) => [...i.reported]))].sort((a, b) => count(b) - count(a));
  }, [items]);

  // それぞれの条件の件数は、もう一方の条件で絞ったあとの数にする。0件になる条件は出さない
  const bySpecial = items.filter((i) => !special || SPECIAL[special].test(i));
  const byRegion = items.filter((i) => region === "all" || i.reported.has(region));
  const shown = bySpecial.filter((i) => byRegion.includes(i));
  const regionOptions = regions
    .map((key) => ({ key, label: countryName(key), count: bySpecial.filter((i) => i.reported.has(key)).length }))
    .filter((o) => o.count > 0);
  const specialOptions = (Object.keys(SPECIAL) as Special[])
    .map((key) => ({ key, label: SPECIAL[key].label, count: byRegion.filter(SPECIAL[key].test).length }))
    .filter((o) => o.count > 0);

  return (
    <>
      <div className="controls">
        <ChipRow
          label="報じた国"
          options={[{ key: "all", label: "すべての国", count: bySpecial.length }, ...regionOptions]}
          value={region}
          onChange={setRegion}
        />
        {specialOptions.length > 0 && (
          <ChipRow
            label="報じられ方"
            options={specialOptions}
            value={special ?? ""}
            onChange={(key) => setSpecial(special === key ? null : (key as Special))}
          />
        )}
      </div>

      <main className="events">
        {items.length === 0 && (
          <p className="empty">
            まだ掲載できる出来事がありません。海外の{MIN_OUTLETS}つ以上の媒体（うち1つ以上は国営・政府系ではない媒体）が報じた出来事を掲載します。
          </p>
        )}
        {shown.map((item) => (
          <EventCard
            key={item.ev.id}
            item={item}
            outlets={outlets}
            region={region}
            view={view}
            onView={setView}
          />
        ))}
      </main>
    </>
  );
}
