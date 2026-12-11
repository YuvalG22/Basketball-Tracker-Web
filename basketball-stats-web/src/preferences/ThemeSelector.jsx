import { usePreferences } from "./context";

export default function ThemeSelector() {
  const { t, theme, setTheme } = usePreferences();
  return <div role="group" aria-label={t("Theme")} className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-xl border border-line bg-raised p-1">
    {[["light", "Light"], ["dark", "Dark"]].map(([value, label]) => <button
      key={value}
      type="button"
      aria-pressed={theme === value}
      onClick={() => setTheme(value)}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 text-sm font-semibold transition-colors ${theme === value ? "bg-accent text-white shadow-sm" : "text-muted hover:bg-surface hover:text-ink"}`}
    >
      <svg className="hidden sm:block" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {value === "light" ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" /></> : <path d="M20.9 13a9 9 0 0 1-9.9-9.9A9 9 0 1 0 20.9 13Z" />}
      </svg>
      {t(label)}
    </button>)}
  </div>;
}
