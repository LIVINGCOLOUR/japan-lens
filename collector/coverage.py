"""日本の主要媒体（NHK・全国紙・在京キー局）が出来事を報じたかを、Google News の検索で確かめる。
日本の出来事（main.py）と世界の主要ニュース（world.py）の両方から使う。

「見つからない」は、日本の媒体が報じていないと受け取られやすい、このサイトでいちばん重い表示なので、
- 検索や AI の確認が失敗したときは「見つからない」と記録しない（まだ確かめていないものとして次回に回す）
- 検索語の全部を含むことは求めない。細かい語や、字を間違えた人名が1つあるだけで、
  どの媒体も報じていないことになってしまうため（build_query）
- 日本の報道が海外より遅れることがあるので、見つからない間は、探す期間が終わるまで毎回探し直す
"""

import sys
import time
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse

from fetch import google_news
from outlets import JAPAN_MAIN_OUTLETS

# 探す期間: 海外の最初の記事の少し前から、最後の記事の少しあとまで
BEFORE_DAYS = 2
AFTER_DAYS = 4
# AI に見せる候補の数（1媒体あたり）。検索語をゆるめているので、正しい記事が11番目に出たこともある（2026-12-24）
PER_OUTLET = 20
# 検索の間隔と、失敗したときに試し直すまでの待ち時間。試し直しは1回だけ
PAUSE_SECONDS = 0.5
RETRY_SECONDS = 15
# 続けてこの数の出来事で失敗したら、その回はやめる（断られているのに問い合わせ続けない）
MAX_FAILURES = 3


class SearchError(Exception):
    pass


def checked(ev):
    """検索できたことがあるか。japan_main_count（確かめたときの記事の数）は、検索できたときだけ記録する。
    web/src/lib/japan-main.ts の japanMainState と同じにする。"""
    return ev.get("japan_main_count") is not None or bool(ev.get("japan_main"))


def needs_check(ev, n_articles):
    if not (ev.get("search_ja") or "").split():
        return False  # 検索語がまだない
    if not checked(ev):
        return True
    if not ev.get("japan_main"):
        # 探す期間が終わる前の「見つからない」は途中の結果なので、終わってからもう一度確かめる
        return datetime.fromisoformat(ev["japan_main_checked_at"]) < _window(ev)[1]
    return ev.get("japan_main_count") != n_articles and bool(_missing_outlets(ev))


def _window(ev):
    return (datetime.fromisoformat(ev["first_seen"]) - timedelta(days=BEFORE_DAYS),
            datetime.fromisoformat(ev["updated_at"]) + timedelta(days=AFTER_DAYS))


def _missing_outlets(ev):
    found = {f["outlet"] for f in ev.get("japan_main") or []}
    return [o for o in JAPAN_MAIN_OUTLETS if o["name"] not in found]


def build_query(ev, domain):
    """1語目と、残りの語のどれか1つを含む記事を探す（「(A B) OR (A C)」の形は、Google News では正しく働かない）。"""
    main_word, *others = ev["search_ja"].split()
    words = f"{main_word} ({' OR '.join(others)})" if others else main_word
    first, last = _window(ev)
    return f"{words} site:{domain} after:{first:%Y-%m-%d} before:{last:%Y-%m-%d}"


def _query(query):
    for wait in (RETRY_SECONDS, 0):
        entries, err = google_news(query, "ja", "JP")
        time.sleep(wait if err else PAUSE_SECONDS)
        if not err:
            return entries
    raise SearchError(err)


def _is_from(entry, domain):
    return urlparse(entry["source"]).netloc.lower() in (domain, "www." + domain)


def search(ev, outlets):
    """媒体ごとに検索して候補を集める。全媒体をまとめて1回で検索すると、結果が一部の媒体に偏って
    報じている媒体を見落とすうえ、期間の指定も効かない（2026-12-24 に確認）。"""
    found = []
    for o in outlets:
        entries = [e for e in _query(build_query(ev, o["domain"])) if e["link"] and _is_from(e, o["domain"])]
        found += [{"outlet": o["name"], "title": e["title"], "url": e["link"],
                   "published_at": e["published"].isoformat()} for e in entries[:PER_OUTLET]]
    return found


def check(ev):
    """出来事を報じた記事の一覧を返す（なければ空）。前に見つかった媒体は探し直さず、その結果を残す。"""
    from ai import AIError, confirm_japan_coverage

    candidates = {f"c{i}": c for i, c in enumerate(search(ev, _missing_outlets(ev)))}
    ids = confirm_japan_coverage(ev, [{"id": k, **c} for k, c in candidates.items()]) if candidates else []
    matched = [candidates[i] for i in dict.fromkeys(ids) if i in candidates]
    if ids and not matched:  # AI は報じた記事があると答えたので、「見つからない」とは記録しない
        raise AIError("候補にない id だけが返りました")
    return list(ev.get("japan_main") or []) + matched


def check_all(pending, save, limit=20):
    """pending（出来事と記事の数の組）を順に確かめて save(出来事, 結果) に渡し、確かめた数を返す。"""
    from ai import AIError

    done = failed = 0
    # まだ一度も確かめていない出来事を先にする（後回しにすると、確かめないまま掲載の期間が終わることがある）
    for ev, n_articles in sorted(pending, key=lambda p: checked(p[0])):
        if done >= limit or failed >= MAX_FAILURES:
            break
        try:
            found = check(ev)
        except (SearchError, AIError) as e:
            print(f"  日本の主要媒体を確かめられませんでした（次回に回します）: {e}", file=sys.stderr)
            failed += 1
            continue
        save(ev, {"japan_main": found, "japan_main_count": n_articles,
                  "japan_main_checked_at": datetime.now(timezone.utc).isoformat()})
        done, failed = done + 1, 0
    return done
