"use client";

import { useState } from "react";
import { Toggle, useFold } from "@/components/Controls";
import { CountryRows, countryName } from "@/components/Countries";
import EventArticles, { type CardView } from "@/components/EventArticles";
import JapanMainStatus from "@/components/JapanMainStatus";
import { formatDate } from "@/lib/format";
import { japanMainState } from "@/lib/japan-main";
import { isGovernment } from "@/lib/rules";
import { countriesByTone, TONE_LABEL } from "@/lib/tone";
import type { Article, NewsEvent, Outlet, Tone } from "@/lib/types";

export type EventItem = { ev: NewsEvent; overseas: Article[]; japan: Article[]; reported: Set<string>; outletCount: number };

/** 論調を判定できた記事がこれより少ないときは、割合の帯にしない（1〜2件でも、はっきりした傾向があるように見えるため） */
const MIN_FOR_BAR = 3;

function ToneCounts({ articles }: { articles: Article[] }) {
  // 「評価なし」の記事は割合に含めない
  const judged = articles.filter((a) => a.tone !== "none");
  const unjudged = articles.length - judged.length;
  if (judged.length === 0) {
    return <p className="dist-note">見出しとリード文から論調を判断できる記事はありませんでした。</p>;
  }
  const counts = (["crit", "neu", "fav"] as const).map((tone) => ({ tone, n: judged.filter((a) => a.tone === tone).length }));
  return (
    <div className="dist">
      <p className="dist-ttl">記事の数でみた論調{unjudged > 0 && `（評価なし ${unjudged}件を除く）`}</p>
      {judged.length >= MIN_FOR_BAR && (
        <div className="bar" aria-hidden="true">
          {counts.filter((c) => c.n).map((c) => (
            <span key={c.tone} style={{ flexGrow: c.n, background: `var(--${c.tone})` }} />
          ))}
        </div>
      )}
      <div className="dist-lbl">
        {counts.map((c) => (
          <span key={c.tone}>
            {TONE_LABEL[c.tone]} <b>{c.n}</b>
          </span>
        ))}
      </div>
    </div>
  );
}

/** 国営・政府系の媒体の論調。「海外の見方」の集計には含めず、国ごとに分けて示す */
function GovernmentTone({ articles, outlets }: { articles: Article[]; outlets: Map<string, Outlet> }) {
  if (articles.length === 0) return null;
  const byCountry = new Map<string, Article[]>();
  for (const a of articles) {
    const c = outlets.get(a.outlet_id)?.country_code ?? "";
    byCountry.set(c, [...(byCountry.get(c) ?? []), a]);
  }
  return (
    <div className="gov-tone">
      <p className="gov-tone-ttl">国営・政府系メディアの論調（上の集計には含めていません）</p>
      <ul>
        {[...byCountry].map(([c, list]) => {
          const names = [...new Set(list.map((a) => outlets.get(a.outlet_id)?.name ?? a.outlet_id))].join("・");
          const counts = (["crit", "neu", "fav", "none"] as Tone[])
            .map((t) => ({ t, n: list.filter((a) => a.tone === t).length }))
            .filter((x) => x.n);
          return (
            <li key={c}>
              <b>{countryName(c)}</b>
              <span className="gov-tone-names">{names}</span>
              {counts.map((x) => (
                <span key={x.t} className={`tone ${x.t}`}>
                  {TONE_LABEL[x.t]} {x.n}
                </span>
              ))}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const BASIS_NOTE: Record<string, string> = {
  japanese_media: "日本の媒体（The Japan Times・JAPAN Forward）の報道から",
  overseas_reports: "海外の記事が伝えた日本側の説明から",
};

function JapanDetails({ ev }: { ev: NewsEvent }) {
  return (
    <>
      {ev.japan_position_ja && ev.japan_views && ev.japan_views.length > 0 && (
        <div className="jp-views">
          {ev.japan_split && <p className="jp-split">日本の報道の間でも見方が分かれています</p>}
          <ul>
            {ev.japan_views.map((v) => (
              <li key={v.outlet}>
                <b>{v.outlet}</b>
                {v.view_ja}
              </li>
            ))}
          </ul>
        </div>
      )}
      {ev.japan_position_ja && ev.japan_basis && BASIS_NOTE[ev.japan_basis] && (
        <p className="stance-note">{BASIS_NOTE[ev.japan_basis]}</p>
      )}
      <div className="jp-main">
        <JapanMainStatus ev={ev} />
        {ev.japan_main && ev.japan_main.length > 0 && (
          <div className="jp-main-chips">
            {ev.japan_main.map((f) => (
              <a key={f.outlet} className="jp-main-chip" href={f.url} target="_blank" rel="noopener noreferrer" title={f.title}>
                {f.outlet} ↗
              </a>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

/** たたんだ状態では要点だけを見せ、「くわしく見る」で全文と内訳を開く */
export default function EventCard({
  item,
  outlets,
  region,
  view,
  onView,
}: {
  item: EventItem;
  outlets: Map<string, Outlet>;
  region: string;
  view: CardView;
  onView: (view: CardView) => void;
}) {
  const { ev, overseas, japan, reported, outletCount } = item;
  const { open, toggle, section } = useFold();
  const [showArticles, setShowArticles] = useState(false);
  const isGov = (a: Article) => isGovernment(outlets.get(a.outlet_id));
  const text = open ? undefined : "clamp";

  return (
    <section className="event" ref={section} tabIndex={-1} aria-labelledby={`event-${ev.id}`}>
      <div className="ev-head">
        <div className="ev-meta">
          <span className="tag">{ev.category}</span>
          <span>最新の記事 {formatDate(ev.updated_at)}</span>
          <span>
            海外{outletCount}媒体・{reported.size}か国
          </span>
        </div>
        <h2 className="ev-title" id={`event-${ev.id}`}>{ev.title_ja}</h2>
        {open && <p className="ev-fact">{ev.fact_ja}</p>}
      </div>

      <div className="reported">
        {reported.size === 1 && <p className="only-one">記事が見つかったのは、{countryName([...reported][0])}の媒体だけです</p>}
        {ev.target ? (
          <>
            <p className="tone-target">「{ev.target}」への各国の論調</p>
            <CountryRows rows={countriesByTone(overseas, outlets)} />
          </>
        ) : (
          <CountryRows rows={[{ tone: "reported", countries: [...reported].map((code) => ({ code })) }]} />
        )}
      </div>

      <div className="summary-grid">
        <section className="stance japan" aria-label="日本の立場">
          <h3>日本の立場</h3>
          {ev.japan_position_ja ? (
            <p className={text}>{ev.japan_position_ja}</p>
          ) : (
            <p className="stance-empty">日本側の立場を示す報道はまだ集まっていません。</p>
          )}
          {open ? <JapanDetails ev={ev} /> : japanMainState(ev) === "none" && <JapanMainStatus ev={ev} />}
        </section>
        <section className="stance overseas" aria-label="海外の見方">
          <h3>それに対して、海外では</h3>
          {ev.overseas_view_ja ? <p className={text}>{ev.overseas_view_ja}</p> : <p className="stance-empty">まとめを作成中です。</p>}
          {open && ev.target && (
            <>
              <ToneCounts articles={overseas.filter((a) => !isGov(a))} />
              <GovernmentTone articles={overseas.filter(isGov)} outlets={outlets} />
            </>
          )}
        </section>
      </div>

      <div className="ev-actions">
        <Toggle open={open} onClick={toggle}>
          {open ? "たたむ" : "くわしく見る"}
        </Toggle>
        <Toggle open={showArticles} onClick={() => setShowArticles(!showArticles)}>
          {showArticles ? "各社の記事を閉じる" : "各社の記事を見る"}
          <span className="toggle-n">{overseas.length + japan.length}件</span>
        </Toggle>
      </div>
      {showArticles && (
        <EventArticles overseas={overseas} japan={japan} outlets={outlets} region={region} view={view} onView={onView} />
      )}
    </section>
  );
}
