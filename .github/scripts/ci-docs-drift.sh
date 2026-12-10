#!/usr/bin/env bash
# ci-docs-drift.sh (.github/scripts) — چک قطعی انحراف مستندات (docs-drift) برای CI
#
# چرا این اسکریپت هست: قانون «عدم انحراف مستندات» (AGENTS.md §۱ بند ۶) می‌گوید
# هیچ تغییر فنی کامل نیست مگر اینکه اسناد هم‌زمان به‌روز شوند. این اسکریپت همان
# قانون را به یک چک دترمینستیک (قطعی و بدون وابستگی جدید) تبدیل می‌کند و در جاب
# «Mandatory Docs Check» ورک‌فلو `.github/workflows/ai-pr-check.yml` اجرا می‌شود.
#
# چک‌ها (هر مورد با پیام روشن FAIL می‌کند):
#   (a) اگر PR کد محصول (`artifacts/`، `lib/`، `scripts/` یا کانفیگ ریشه
#       `package.json`/`pnpm-workspace.yaml`) را لمس کند ولی نه
#       `PROJECT_STATUS.md` و نه `CHANGELOG.md` را به‌روز کرده باشد → FAIL.
#       مبنای مقایسه: `git diff --name-only <merge-base> HEAD` با بیس PR
#       (`$GITHUB_BASE_REF` در CI، پیش‌فرض `main`؛ آرگومان اول اسکریپت هم
#       می‌تواند بیس را بدهد). اگر بیس قابل حل نباشد: اجرای محلی هشدار
#       می‌دهد و چک (a) را SKIP می‌کند، ولی در CI (متغیر `GITHUB_ACTIONS`)
#       FAIL می‌کند — چک قرمزِ بی‌صدا بدتر از چک قرمزِ بلند است؛ جاب
#       docs-check برای همین با `fetch-depth: 0` چک‌اوت می‌کند.
#   (b) `README.md` باید نشانگرهای بنر `<!-- FOROOSHYAR-BANNER:START -->` و
#       `<!-- FOROOSHYAR-BANNER:END -->` و آدرس دموی زنده
#       `https://forooshyar.gerdoo.app` را داشته باشد (قرارداد با PR-B).
#   (c) `AGENTS.md` نباید «Antigravity» یا «Kiri» را به‌عنوان ابزار جاری
#       ذکر کند (گارد رگرسیون پس از خروج آن‌ها از چرخه توسعه).
#       استثنا: رخدادهای داخل بخشی که تیتر آن شامل «تاریخچه» است، تاریخی
#       محسوب می‌شوند و نادیده گرفته می‌شوند — ردیابی بخش با awk و با رعایت
#       تودرتویی تیترها انجام می‌شود (زیربخش یک بخش «تاریخچه» هم تاریخی است،
#       تا وقتی تیتر هم‌سطح یا بالاترِ غیرتاریخی نیامده باشد).
#       تطابق case-insensitive است و بلاک‌های کد فنس‌دار (```) و URLها پیش
#       از تطابق حذف می‌شوند: «هرگز از Kiri استفاده نکن» در متن عادی فلگ
#       می‌شود، ولی Kiri داخل بلاک کد یا URL نه؛ و kiri/antigravity با حروف
#       کوچک دیگر از چک رد نمی‌شوند.
#   (d) چک‌های وجود فایل‌های الزامی که قبلاً مستقیم در ورک‌فلو بودند
#       (`PROJECT_STATE.md` ،`ARCHITECTURE_GRAPH.md` ،`docs/README.md` ،`AGENTS.md`)
#       به این اسکریپت منتقل شده‌اند تا اجرای محلی و CI یکسان باشد.
#
# استفاده:
#   bash .github/scripts/ci-docs-drift.sh [base-ref]
# خروج ۰ = همه چک‌ها سبز؛ خروج ۱ = دست‌کم یک چک FAIL.
set -uo pipefail

cd "$(git rev-parse --show-toplevel 2>/dev/null || pwd)"

FAILURES=0

fail() { echo "❌ $1"; FAILURES=$((FAILURES + 1)); }
pass() { echo "✅ $1"; }

# --- (d) چک وجود فایل‌های الزامی -------------------------------------------
echo "Verifying documentation files exist..."
for f in PROJECT_STATE.md ARCHITECTURE_GRAPH.md docs/README.md AGENTS.md; do
  if [ -f "$f" ]; then
    pass "$f present"
  else
    fail "Error: $f is missing!"
  fi
done

# --- (a) تغییر کد محصول بدون به‌روزرسانی وضعیت/تغییرات ----------------------
BASE_REF="${1:-${GITHUB_BASE_REF:-main}}"
BASE_REMOTE_REF="origin/${BASE_REF}"
MERGE_BASE=""

if git rev-parse --verify --quiet "$BASE_REMOTE_REF" >/dev/null; then
  MERGE_BASE="$(git merge-base "$BASE_REMOTE_REF" HEAD 2>/dev/null || true)"
else
  echo "⚠️ Base ref '$BASE_REMOTE_REF' not found locally; trying one bounded fetch..."
  if git fetch --depth 100 origin "$BASE_REF" >/dev/null 2>&1 \
     && git rev-parse --verify --quiet "$BASE_REMOTE_REF" >/dev/null; then
    MERGE_BASE="$(git merge-base "$BASE_REMOTE_REF" HEAD 2>/dev/null || true)"
  fi
fi

if [ -z "$MERGE_BASE" ]; then
  if [ -n "${GITHUB_ACTIONS:-}" ]; then
    fail "could not resolve base ref '$BASE_REMOTE_REF' in CI; check (a) cannot run. The docs-check job's checkout must use fetch-depth: 0."
  else
    echo "⚠️ WARNING: could not resolve base ref '$BASE_REMOTE_REF'; SKIPPING check (a) (product-code vs docs check)."
  fi
else
  CHANGED="$(git diff --name-only "$MERGE_BASE" HEAD)"
  PRODUCT_TOUCHED="$(printf '%s\n' "$CHANGED" | grep -E '^(artifacts|lib|scripts)/|^package\.json$|^pnpm-workspace\.yaml$' || true)"
  DOCS_TOUCHED="$(printf '%s\n' "$CHANGED" | grep -E '^(PROJECT_STATUS\.md|CHANGELOG\.md)$' || true)"
  if [ -n "$PRODUCT_TOUCHED" ] && [ -z "$DOCS_TOUCHED" ]; then
    fail "Check (a): PR touches product code under artifacts/, lib/, scripts/ or root config (package.json, pnpm-workspace.yaml) without updating PROJECT_STATUS.md or CHANGELOG.md. Product files changed:"
    printf '%s\n' "$PRODUCT_TOUCHED" | sed 's/^/    - /'
    echo "   → Update PROJECT_STATUS.md (and CHANGELOG.md when user-facing behavior changes), per the Zero Docs-Drift rule (AGENTS.md §1.6)."
  else
    pass "Check (a): product-code change is accompanied by PROJECT_STATUS.md/CHANGELOG.md (or no product code touched)."
  fi
fi

# --- (b) نشانگرهای بنر و آدرس دموی زنده در README.md -------------------------
BANNER_MISSING=0
for marker in '<!-- FOROOSHYAR-BANNER:START -->' '<!-- FOROOSHYAR-BANNER:END -->' 'https://forooshyar.gerdoo.app'; do
  if ! grep -Fq -- "$marker" README.md; then
    echo "❌ Check (b): README.md is missing '$marker'"
    BANNER_MISSING=1
  fi
done
if [ "$BANNER_MISSING" -eq 1 ]; then
  fail "Check (b): README.md must contain the FOROOSHYAR-BANNER markers and the live demo URL https://forooshyar.gerdoo.app (contract with the README redesign)."
else
  pass "Check (b): README.md contains the banner markers and the live demo URL."
fi

# --- (c) نبود Antigravity/Kiri به‌عنوان ابزار جاری در AGENTS.md -------------
# awk: ردیابی بخش جاری؛ در بخش «تاریخچه» (و زیربخش‌های آن) رخدادها مجازند.
# بلاک‌های کد فنس‌دار و URLها پیش از تطابق حذف می‌شوند؛ تطابق case-insensitive است.
VIOLATIONS="$(awk '
  /^```/ { in_fence = !in_fence; next }
  in_fence { next }
  /^#{1,6}[[:space:]]/ {
    # سطح تیتر = تعداد #
    match($0, /^#+/); level = RLENGTH
    if ($0 ~ /تاریخچه/) { in_history = 1; history_level = level }
    else if (in_history && level <= history_level) { in_history = 0 }
  }
  !in_history {
    line = $0
    gsub(/https?:\/\/[^[:space:]\)\]]*/, "", line)
    low = tolower(line)
    if (low ~ /antigravity/ || low ~ /kiri/) {
      word = (low ~ /antigravity/) ? "Antigravity" : "Kiri"
      print FILENAME ":" FNR ": " word
    }
  }
' AGENTS.md)"
if [ -n "$VIOLATIONS" ]; then
  fail "Check (c): AGENTS.md still mentions retired tooling as current tooling:"
  printf '%s\n' "$VIOLATIONS" | sed 's/^/    - /'
  echo "   → Remove the mentions, or move them under a section whose heading contains \"تاریخچه\" (history) if they are historical notes."
else
  pass "Check (c): AGENTS.md has no Antigravity/Kiri outside history sections."
fi

# --- جمع‌بندی -----------------------------------------------------------------
if [ "$FAILURES" -gt 0 ]; then
  echo "❌ Docs-drift check FAILED with $FAILURES failure(s)."
  exit 1
fi
echo "✅ All docs-drift checks passed."
exit 0
