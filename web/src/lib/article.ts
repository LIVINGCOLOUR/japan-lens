/** 見出しや根拠の原文の言語（読み上げと字形のために lang に入れる） */
export function originalLang(text: string, countryCode?: string) {
  if (/[가-힣]/.test(text)) return "ko";
  return countryCode === "DE" ? "de" : "en";
}

/** AI に本文を読ませる予約ができる記事か。Google News 経由のリンクは、元の記事の URL が分からないので読めない */
export function canReadWithAI(url: string) {
  return url.startsWith("http") && !url.startsWith("https://news.google.com/");
}
