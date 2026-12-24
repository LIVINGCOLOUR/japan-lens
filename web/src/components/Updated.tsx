import { formatDateTime } from "@/lib/format";

/** 記事を最後に集めた日時 */
export default function Updated({ at }: { at: string | null }) {
  if (!at) return null;
  return (
    <p className="updated">
      最終更新 <time dateTime={at}>{formatDateTime(at)}</time>（1日1回）
    </p>
  );
}
