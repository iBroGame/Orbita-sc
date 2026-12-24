import type { Lang } from "./i18n";

export function money(value: number, lang: Lang): string {
  return new Intl.NumberFormat(lang === "ru" ? "ru-RU" : "en-US", { maximumFractionDigits: 0 }).format(
    Math.round(value),
  );
}

export function num(value: number, lang: Lang, digits = 0): string {
  return new Intl.NumberFormat(lang === "ru" ? "ru-RU" : "en-US", {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(value);
}

export function ago(iso: string | null, lang: Lang): string {
  if (!iso) return "";
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return "";
  const minutes = Math.max(0, Math.round((Date.now() - then) / 60000));
  if (minutes < 1) return lang === "ru" ? "только что" : "just now";
  if (minutes < 60) return lang === "ru" ? `${minutes} мин назад` : `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return lang === "ru" ? `${hours} ч назад` : `${hours} h ago`;
  return new Intl.DateTimeFormat(lang === "ru" ? "ru-RU" : "en-US", { dateStyle: "medium" }).format(then);
}
