import { japanMainState, japanMainText, type JapanMainRecord } from "@/lib/japan-main";

/** 日本の主要媒体（NHK・全国紙・在京キー局）が報じたかを示す一文。「あえて報じない」を見えるようにする */
export default function JapanMainStatus({ ev }: { ev: JapanMainRecord }) {
  if (japanMainState(ev) !== "none") return <p className="jp-main-ttl">{japanMainText(ev)}</p>;
  return (
    <div>
      <p className="jp-main-none">{japanMainText(ev)}</p>
      <p className="jp-main-ttl">
        NHK・全国紙5紙・在京の民放4局のサイトを検索した結果です。報じていないと断定するものではありません。
      </p>
    </div>
  );
}
