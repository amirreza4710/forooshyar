// ظاهر موقت کارت محصول تا وقتی عکس واقعی ندارد (PR-3، مورد k):
// هر دسته یک ایموجی و یک رنگ پس‌زمینه متمایز می‌گیرد تا ۲۰۰ کارت
// دیگر یک‌شکل نباشند. عکس واقعی (data-URL/URL) همیشه اولویت دارد.

export interface CategoryStyle {
  emoji: string;
  tile: string;
}

const STYLES: Record<string, CategoryStyle> = {
  "نوشیدنی": { emoji: "🧃", tile: "bg-sky-500/15 text-sky-700 dark:text-sky-300" },
  "تنقلات": { emoji: "🥨", tile: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  "لبنیات": { emoji: "🥛", tile: "bg-blue-500/15 text-blue-700 dark:text-blue-300" },
  "قهوه و دمنوش": { emoji: "☕", tile: "bg-orange-800/15 text-orange-800 dark:text-orange-300" },
  "قهوه و کافی": { emoji: "☕", tile: "bg-orange-800/15 text-orange-800 dark:text-orange-300" },
  "شوینده": { emoji: "🧴", tile: "bg-teal-500/15 text-teal-700 dark:text-teal-300" },
  "کنسرو و سس": { emoji: "🥫", tile: "bg-red-500/15 text-red-700 dark:text-red-300" },
  "بیسکویت و کیک": { emoji: "🍪", tile: "bg-yellow-600/15 text-yellow-800 dark:text-yellow-300" },
  "آدامس و آبنبات": { emoji: "🍬", tile: "bg-pink-500/15 text-pink-700 dark:text-pink-300" },
  "آدامس": { emoji: "🍬", tile: "bg-pink-500/15 text-pink-700 dark:text-pink-300" },
  "آبنبات": { emoji: "🍬", tile: "bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300" },
  "ژله": { emoji: "🍮", tile: "bg-rose-500/15 text-rose-700 dark:text-rose-300" },
  "سس و اسپری ترش": { emoji: "🥫", tile: "bg-lime-600/15 text-lime-700 dark:text-lime-300" },
  "آبمیوه پودری": { emoji: "🥤", tile: "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300" },
  "خوشبوکننده دهان": { emoji: "💊", tile: "bg-violet-500/15 text-violet-700 dark:text-violet-300" },
  "پاستیل": { emoji: "🐛", tile: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  "مارشمالو": { emoji: "🍡", tile: "bg-stone-500/15 text-stone-700 dark:text-stone-300" },
  "شانسی (تنوعی)": { emoji: "🎁", tile: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300" },
  "نمونه": { emoji: "📦", tile: "bg-slate-500/15 text-slate-700 dark:text-slate-300" },
};

const FALLBACKS: CategoryStyle[] = [
  { emoji: "📦", tile: "bg-slate-500/15 text-slate-700 dark:text-slate-300" },
  { emoji: "🛒", tile: "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300" },
  { emoji: "🏷️", tile: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  { emoji: "🧺", tile: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  { emoji: "🥡", tile: "bg-rose-500/15 text-rose-700 dark:text-rose-300" },
  { emoji: "🍱", tile: "bg-violet-500/15 text-violet-700 dark:text-violet-300" },
];

/** سبک نمایشی دسته؛ برای دسته ناشناخته بر اساس هش نام، پایدار انتخاب می‌شود. */
export function categoryStyle(category?: string | null): CategoryStyle {
  if (category && STYLES[category]) return STYLES[category];
  const name = category ?? "";
  let hash = 7;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return FALLBACKS[hash % FALLBACKS.length]!;
}
