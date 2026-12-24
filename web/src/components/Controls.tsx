"use client";

import { useRef, useState } from "react";

type Option = { key: string; label: string; count: number };

/** 絞り込みの列。押すと出来事の一覧がその条件だけになる。幅が足りなければ横に送る */
export function ChipRow({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Option[];
  value: string;
  onChange: (key: string) => void;
}) {
  return (
    <div className="chip-row" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.key} className="chip" aria-pressed={value === o.key} onClick={() => onChange(o.key)}>
          {o.label} <span className="chip-n">{o.count}</span>
        </button>
      ))}
    </div>
  );
}

/** 並び順や見出しの言葉など、どちらか1つを選ぶ切り替え */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { key: T; label: string }[];
  value: T;
  onChange: (key: T) => void;
}) {
  return (
    <div className="group" role="group" aria-label={label}>
      <span className="lbl">{label}</span>
      <div className="seg">
        {options.map((o) => (
          <button key={o.key} aria-pressed={value === o.key} onClick={() => onChange(o.key)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export type Headline = "ja" | "en";

export function HeadlineToggle({ value, onChange }: { value: Headline; onChange: (h: Headline) => void }) {
  return (
    <Segmented
      label="見出し"
      options={[
        { key: "ja", label: "要約" },
        { key: "en", label: "原文" },
      ]}
      value={value}
      onChange={onChange}
    />
  );
}

/**
 * 出来事の「くわしく見る／たたむ」。
 * 開いた中身はボタンより上に出るので、読み上げを出来事の先頭から始められるよう、フォーカスを出来事に移す。
 * たたむと下の出来事まで飛んでしまうので、この出来事の先頭を画面に戻す
 */
export function useFold() {
  const [open, setOpen] = useState(false);
  const section = useRef<HTMLElement>(null);
  const toggle = () => {
    setOpen(!open);
    requestAnimationFrame(() => {
      const el = section.current;
      if (!open) el?.focus({ preventScroll: true });
      else if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView();
    });
  };
  return { open, toggle, section };
}

/** 開け閉めのボタン */
export function Toggle({ open, onClick, children }: { open: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button className="toggle" aria-expanded={open} onClick={onClick}>
      {children}
    </button>
  );
}
