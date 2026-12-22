import { usePreferences } from "../preferences/context";
import { getScoringTeamStats } from "../utils/gameStats";
const scoring = [["Largest lead", "largest_lead"], ["Most points in a row", "max_scoring_run"]];
const totals = [["Rebounds", "rebounds"], ["Offensive Rebounds", "offensive_rebounds"], ["Defensive Rebounds", "defensive_rebounds"], ["Assists", "assists"], ["Steals", "steals"], ["Blocks", "blocks"], ["Turnovers", "turnovers"], ["Fouls", "fouls"]];
const shooting = [["Field goals", "fg"], ["2 pointers", "two"], ["3 pointers", "three"], ["Free throws", "ft"]];
export default function TeamStats({ stats, opponentName, game, events, embedded = false }) {
  const { t, teamName } = usePreferences();
  if (!stats) return <p className="p-4 text-muted">{t("Team statistics unavailable")}</p>;
  const scoringStats = getScoringTeamStats(game, events);
  const rows = [...scoring, ...shooting, ...totals];
  const value = (team, key) => scoring.some(([, field]) => field === key) ? scoringStats[team][key] : stats[team]?.[key] ?? 0;
  const home = game?.is_home_game === false ? "opponent" : "afeka";
  const away = home === "afeka" ? "opponent" : "afeka";
  const names = { afeka: teamName("Afeka"), opponent: teamName(opponentName) };
  const colors = { afeka: "var(--momentum-team)", opponent: "var(--momentum-opponent)" };
  return <section className={`team-stats bg-surface p-4 sm:p-6 ${embedded ? "" : "rounded-2xl"}`}>
    {!embedded && <h2 className="text-xl font-bold">{t("Team Stats")}</h2>}
    <div dir="rtl" className={`grid grid-cols-2 gap-4 text-sm font-bold ${embedded ? "" : "mt-4"}`}><span data-team-side="home" className={`team-stats-${home} text-right`}>{names[home]}</span><span data-team-side="away" className={`team-stats-${away} text-left`}>{names[away]}</span></div>
    <div className="mt-3 divide-y divide-line">{rows.map(([label, key]) => {
      if (shooting.some(([, category]) => category === key)) return <div key={key} data-stat={key} dir="rtl" className="grid grid-cols-3 items-center gap-2 py-5">
        <ShootingDonut shooting={stats[home]?.[key]} team={names[home]} label={t(label)} color={colors[home]} />
        <h3 className="text-center text-xs font-semibold text-muted sm:text-sm">{t(label)}</h3>
        <ShootingDonut shooting={stats[away]?.[key]} team={names[away]} label={t(label)} color={colors[away]} />
      </div>;
      const a = value(home, key), b = value(away, key);
      const total = Number(a ?? 0) + Number(b ?? 0) || 1;
      const format = n => n == null ? "—" : n;
      return <div key={key} className="py-3" data-stat={key}>
        <div dir="rtl" className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1fr)] items-center gap-2 text-sm"><span data-team-side="home" dir="ltr" className="text-right tabular-nums" title={a == null ? t("Not recorded") : undefined}>{format(a)}</span><span className="text-center text-xs text-muted">{t(label)}</span><span data-team-side="away" dir="ltr" className="text-left tabular-nums" title={b == null ? t("Not recorded") : undefined}>{format(b)}</span></div>
        {a != null && b != null && <div dir="rtl" className="mt-2 grid grid-cols-2 gap-2" aria-hidden="true"><div dir="ltr" className="flex justify-start rounded-full bg-raised"><span className={`team-stats-bar-${home} h-2.5 rounded-full`} style={{ width: `${a / total * 100}%`, opacity: Number(a) < Number(b) ? 0.7 : 1 }} /></div><div dir="ltr" className="flex justify-end rounded-full bg-raised"><span className={`team-stats-bar-${away} h-2.5 rounded-full`} style={{ width: `${b / total * 100}%`, opacity: Number(b) < Number(a) ? 0.7 : 1 }} /></div></div>}
      </div>;
    })}</div>
  </section>;
}

function ShootingDonut({ shooting, team, label, color }) {
  const { t } = usePreferences();
  const made = shooting?.made ?? 0;
  const attempts = shooting?.attempts ?? (made === 0 ? 0 : null);
  const percentage = attempts === 0 ? 0 : attempts > 0 ? shooting?.percentage ?? made / attempts * 100 : null;
  const progress = percentage == null ? null : Math.max(0, Math.min(100, percentage));
  const percentageLabel = percentage == null ? "—" : `${Number(percentage.toFixed(1))}%`;
  return <div className="flex min-w-0 flex-col items-center gap-2">
    <div className="shooting-donut" role="img" aria-label={`${team} · ${label}: ${percentage == null ? t("Not recorded") : percentageLabel}`}>
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r="27" fill="none" stroke="var(--color-raised)" strokeWidth="5" />
        {progress != null && <circle cx="32" cy="32" r="27" fill="none" stroke={color} strokeWidth="5" pathLength="100" strokeDasharray={`${progress} ${100 - progress}`} transform="rotate(-90 32 32)" />}
      </svg>
      <span className="shooting-donut-label tabular-nums" dir="ltr" aria-hidden="true">{percentageLabel}</span>
    </div>
    <span dir="ltr" className="text-sm font-bold tabular-nums sm:text-base" title={made == null || attempts == null ? t("Not recorded") : undefined}>{made ?? "—"}/{attempts ?? "—"}</span>
  </div>;
}
