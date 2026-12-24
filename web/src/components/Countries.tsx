import { Fragment } from "react";
import { REGION_LABEL } from "@/lib/regions";
import { TONE_LABEL, type CountryTone } from "@/lib/tone";

export const countryName = (code: string) => REGION_LABEL[code] ?? code;

type Row = { tone: CountryTone | "reported"; countries: { code: string; n?: number }[] };

/** 報じた国を「論調　国 件数・国 件数」の行で並べる。色だけに頼らず、論調の言葉も添える。reported は、論調を判定しないときの行 */
export function CountryRows({ rows }: { rows: Row[] }) {
  return (
    <ul className="country-rows">
      {rows.map((r) => (
        <li key={r.tone}>
          {r.tone === "reported" ? <span className="lbl">報じた国</span> : <span className={`tone ${r.tone}`}>{TONE_LABEL[r.tone]}</span>}
          <span>
            {r.countries.map((c, i) => (
              <Fragment key={c.code}>
                {i > 0 && "・"}
                {countryName(c.code)}
                {c.n && <span className="country-n">{c.n}件</span>}
              </Fragment>
            ))}
          </span>
        </li>
      ))}
    </ul>
  );
}
