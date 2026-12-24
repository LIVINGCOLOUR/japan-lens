"use client";

import { useState } from "react";
import { HeadlineToggle, Toggle, useFold, type Headline } from "@/components/Controls";
import { CountryRows, countryName } from "@/components/Countries";
import JapanMainStatus from "@/components/JapanMainStatus";
import { originalLang } from "@/lib/article";
import { splitCountries } from "@/lib/countries";
import { formatDateTime } from "@/lib/format";
import { isGovernment } from "@/lib/rules";
import type { Outlet } from "@/lib/types";
import type { WorldArticle, WorldStory } from "@/lib/world";

function CountryViews({ story, flags }: { story: WorldStory; flags: Map<string, string> }) {
  const views = story.country_views ?? [];
  if (views.length === 0) return null;
  return (
    <ul className="country-views" aria-label="各国の伝え方">
      {views.map((v) => (
        <li key={v.country}>
          <b>
            <span className="flag" aria-hidden="true">{flags.get(v.country)}</span>
            {countryName(v.country)}
          </b>
          {v.view_ja}
        </li>
      ))}
    </ul>
  );
}

function JapanHeadlines({ story }: { story: WorldStory }) {
  return (
    <ul className="jp-links">
      {(story.japan_main ?? []).map((f) => (
        <li key={f.outlet}>
          <span className="jp-links-outlet">{f.outlet}</span>
          <a href={f.url} target="_blank" rel="noopener noreferrer">
            {f.title} ↗
          </a>
        </li>
      ))}
    </ul>
  );
}

function ArticleCard({ article, outlet, headline }: { article: WorldArticle; outlet?: Outlet; headline: Headline }) {
  const original = <span lang={originalLang(article.title, outlet?.country_code)}>{article.title}</span>;
  const [first, second] = headline === "ja" && article.summary_ja ? [article.summary_ja, original] : [original, article.summary_ja];
  return (
    <article className="card">
      <div className="card-body">
        <div className="outlet">
          <span className="flag" aria-hidden="true">{outlet?.flag}</span>
          <span className="cc">{outlet?.country_code}</span>
          <b>{outlet?.name ?? article.outlet_id}</b>
          {outlet && <span className={isGovernment(outlet) ? "own-tag gov" : "own-tag"}>{outlet.ownership}</span>}
        </div>
        {article.angle && <p className="angle">切り口：{article.angle}</p>}
        <p className="headline">{first}</p>
        {second && <p className="summary">{second}</p>}
        <div className="card-foot">
          <time className="time" dateTime={article.published_at}>{formatDateTime(article.published_at)}</time>
          <a href={article.url} target="_blank" rel="noopener noreferrer">
            記事へ ↗
          </a>
        </div>
      </div>
    </article>
  );
}

/** たたんだ状態では要点だけを見せ、「くわしく見る」で全文と各国の伝え方を開く（日本の出来事の EventCard と同じ形） */
export default function WorldStoryCard({
  story,
  outlets,
  flags,
  countries,
  headline,
  onHeadline,
}: {
  story: WorldStory;
  outlets: Map<string, Outlet>;
  flags: Map<string, string>;
  countries: string[];
  headline: Headline;
  onHeadline: (h: Headline) => void;
}) {
  const { open, toggle, section } = useFold();
  const [showArticles, setShowArticles] = useState(false);
  const reporting = story.articles.flatMap((a) => outlets.get(a.outlet_id) ?? []);
  const split = splitCountries(countries, reporting);
  const rows = [
    { tone: "reported" as const, countries: split.independent.map((code) => ({ code })) },
    { tone: "gov" as const, countries: split.gov.map((code) => ({ code })) },
  ].filter((r) => r.countries.length > 0);
  // 国営・政府系の媒体の記事は、独立した媒体の記事のあとに並べる
  const isGov = (a: WorldArticle) => Number(isGovernment(outlets.get(a.outlet_id)));
  const articles = [...story.articles].sort((x, y) => isGov(x) - isGov(y) || y.published_at.localeCompare(x.published_at));
  const text = open ? undefined : "clamp";

  return (
    <section className="event" ref={section} tabIndex={-1} aria-labelledby={`story-${story.id}`}>
      <div className="ev-head">
        <div className="ev-meta">
          <span className="tag">{story.category}</span>
          <span>
            {story.n_countries}か国・{story.n_outlets}媒体
          </span>
        </div>
        <h3 className="ev-title" id={`story-${story.id}`}>{story.title_ja}</h3>
        {open && story.fact_ja && <p className="ev-fact">{story.fact_ja}</p>}
      </div>

      <div className="reported">
        <CountryRows rows={rows} />
      </div>

      <div className="summary-grid">
        <section className="stance overseas" aria-label="国による伝え方の違い">
          <h4>国による伝え方の違い</h4>
          {story.difference_ja ? <p className={text}>{story.difference_ja}</p> : <p className="stance-empty">まとめを作成中です。</p>}
          {open && <CountryViews story={story} flags={flags} />}
        </section>
        <section className="stance japan" aria-label="日本の主要媒体では">
          <h4>日本の主要媒体では</h4>
          {story.japan_view_ja && <p className={text}>{story.japan_view_ja}</p>}
          {(open || !story.japan_view_ja) && <JapanMainStatus ev={story} />}
          {open && <JapanHeadlines story={story} />}
        </section>
      </div>

      <div className="ev-actions">
        <Toggle open={open} onClick={toggle}>
          {open ? "たたむ" : "くわしく見る"}
        </Toggle>
        <Toggle open={showArticles} onClick={() => setShowArticles(!showArticles)}>
          {showArticles ? "各社の記事を閉じる" : "各社の記事を見る"}
          <span className="toggle-n">{story.articles.length}件</span>
        </Toggle>
      </div>
      {showArticles && (
        <div>
          <div className="articles-bar">
            <HeadlineToggle value={headline} onChange={onHeadline} />
          </div>
          <div className="cards">
            {articles.map((a) => (
              <ArticleCard key={a.id} article={a} outlet={outlets.get(a.outlet_id)} headline={headline} />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
