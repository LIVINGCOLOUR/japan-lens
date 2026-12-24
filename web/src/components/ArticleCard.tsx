"use client";

import { useState } from "react";
import type { Headline } from "@/components/Controls";
import { canReadWithAI, originalLang } from "@/lib/article";
import { formatDateTime } from "@/lib/format";
import { isGovernment } from "@/lib/rules";
import { TONE_LABEL } from "@/lib/tone";
import type { Article, Outlet, ReaderReading } from "@/lib/types";

type ReadState = "idle" | "loading" | ReaderReading | { status: "queued" | "error"; message: string };

/**
 * 記事の本文を AI に読ませる予約をする（worker/index.ts）。その場では AI を呼ばず、1日1回の収集でまとめて読む。
 * 「AIで本文を読む」を押したときと、「記事へ」で記事を開いたときに動く（読者の操作があったときだけ）
 */
function useReadWithAI(article: Article) {
  const [state, setState] = useState<ReadState>(article.reader_reading ?? "idle");
  const run = async () => {
    if (state !== "idle" || !canReadWithAI(article.url)) return; // 予約中・読み込み済み・読めない記事なら何もしない
    setState("loading");
    try {
      const res = await fetch("/api/read", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: article.id }),
        // 記事を新しいタブで開いた直後でも、要求を最後まで送る
        keepalive: true,
      });
      setState((await res.json()) as ReadState);
    } catch {
      setState({ status: "error", message: "予約に失敗しました。時間をおいて試してください。" });
    }
  };
  return { state, run };
}

function ReadWithAI({ state, run, lang }: { state: ReadState; run: () => void; lang: string }) {
  if (state === "idle") {
    return (
      <button className="read-ai" onClick={run}>
        AIで本文を読む
      </button>
    );
  }
  if (state === "loading") return <p className="read-ai-note" role="status">予約しています…</p>;
  if (state.status !== "ok") return <p className="read-ai-note" role="status">{state.message}</p>;
  return (
    <div className="read-ai-result">
      <p className="read-ai-ttl">
        AIが本文を読んだ要約
        <span className={`tone ${state.tone}`}>本文での論調：{TONE_LABEL[state.tone]}</span>
      </p>
      <p>{state.summary_ja}</p>
      {state.evidence && (
        <p className="evidence">
          根拠 <q lang={lang}>{state.evidence}</q>
        </p>
      )}
    </div>
  );
}

function basisNote(article: Article) {
  if (article.read_by_reader) return "読者の操作でAIが記事の本文を読んで判定";
  return article.basis === "body" ? "記事の本文を読んで判定" : "見出しとリード文から判定";
}

export default function ArticleCard({ article, outlet, headline }: { article: Article; outlet?: Outlet; headline: Headline }) {
  const reading = useReadWithAI(article);
  const lang = originalLang(article.title, outlet?.country_code);
  const original = <span lang={lang}>{article.title}</span>;
  return (
    <article className="card">
      <div className="band" style={{ background: `var(--${article.tone})` }} />
      <div className="card-body">
        <div className="outlet">
          <span className="flag" aria-hidden="true">{outlet?.flag}</span>
          <span className="cc">{outlet?.country_code}</span>
          <b>{outlet?.name ?? article.outlet_id}</b>
          {outlet && <span className={isGovernment(outlet) ? "own-tag gov" : "own-tag"}>{outlet.ownership}</span>}
          {article.kind === "opinion" && <span className="kind-tag">解説・論説</span>}
        </div>
        {article.angle && <p className="angle">切り口：{article.angle}</p>}
        <p className="headline">{headline === "ja" ? article.summary_ja : original}</p>
        <p className="summary">{headline === "ja" ? original : article.summary_ja}</p>
        {article.evidence && (
          <p className="evidence">
            根拠 <q lang={lang}>{article.evidence}</q>
          </p>
        )}
        {(canReadWithAI(article.url) || reading.state !== "idle") && (
          <ReadWithAI state={reading.state} run={reading.run} lang={lang} />
        )}
        <div className="card-foot">
          <span className="tone-wrap">
            <span className={`tone ${article.tone}`}>{TONE_LABEL[article.tone]}</span>
            <span className="basis" title={basisNote(article)}>
              {article.basis === "body" ? "本文で判定" : "見出しで判定"}
            </span>
          </span>
          <time className="time" dateTime={article.published_at}>{formatDateTime(article.published_at)}</time>
          {article.url.startsWith("http") ? (
            // 記事を開いたら、裏で AI に本文を読ませる（ページの移動は妨げない）
            <a href={article.url} target="_blank" rel="noopener noreferrer" onClick={() => void reading.run()}>
              記事へ ↗
            </a>
          ) : (
            <span className="time">サンプル</span>
          )}
        </div>
      </div>
    </article>
  );
}
