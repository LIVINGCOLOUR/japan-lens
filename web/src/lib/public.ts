import { onePerOutlet } from "./japan-main.ts";
import type { Article, NewsEvent } from "./types.ts";

// ブラウザに渡す項目。収集の途中の情報（検索語・処理した時刻など）は画面で使わないので、ページに含めない
const ARTICLE_FIELDS = [
  "id", "outlet_id", "url", "title", "published_at", "summary_ja", "tone", "angle", "evidence", "kind", "basis",
  "read_by_reader", "reader_reading",
] as const satisfies (keyof Article)[];
const EVENT_FIELDS = [
  "id", "title_ja", "fact_ja", "category", "target", "japan_position_ja", "japan_basis", "japan_views", "japan_split",
  "overseas_view_ja", "japan_main", "japan_main_count", "japan_main_checked_at", "first_seen", "updated_at",
] as const satisfies (keyof NewsEvent)[];

function pick<T, K extends keyof T>(row: T, keys: readonly K[]) {
  return Object.fromEntries(keys.filter((k) => row[k] != null).map((k) => [k, row[k]])) as Pick<T, K>;
}

export function toPublic(e: NewsEvent): NewsEvent {
  return {
    ...pick(e, EVENT_FIELDS),
    japan_main: onePerOutlet(e.japan_main ?? []),
    articles: e.articles.map((a) => pick(a, ARTICLE_FIELDS)),
  };
}
