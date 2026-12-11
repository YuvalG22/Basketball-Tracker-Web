import { useState } from "react";
import { usePreferences } from "../preferences/context";
import { league, leagueUpdatedAt, leagueTeams, leagueGroups, leagueMatches, leagueStageName, leagueTeamName, filterLeagueMatches } from "../data/leagueStandings";
import { findTeam } from "../utils/teamLogos";
import TeamLogo from "../components/TeamLogo";

const columns = [
  ["GP", "Games played", "gamesPlayed"],
  ["W", "Wins", "wins"],
  ["L", "Losses", "losses"],
  ["PF / PA", "Points for / against", "scoringRecord"],
  ["+/-", "Point difference", "pointDifference"],
  ["Pts", "League points", "leaguePoints"],
];
const defaultFilters = { team: "all", stage: "all", round: "all", status: "all" };
const stages = [...new Set(leagueMatches.map(match => match.stage))];

function dateLabel(date, language, options = {}) {
  return new Intl.DateTimeFormat(language === "he" ? "he-IL" : "en-GB", {
    timeZone: league.timezone, day: "numeric", month: "short", year: "numeric", ...options,
  }).format(new Date(date));
}

export default function LeaguePage() {
  const { t, language } = usePreferences();
  const [filters, setFilters] = useState(defaultFilters);
  const matches = filterLeagueMatches(leagueMatches, filters);
  const rounds = [...new Set(leagueMatches.filter(match => filters.stage === "all" || match.stage === filters.stage).map(match => match.round))].sort((a, b) => a - b);
  const dates = new Map();
  for (const match of matches) {
    if (!dates.has(match.date)) dates.set(match.date, []);
    dates.get(match.date).push(match);
  }
  const completed = leagueMatches.filter(match => match.isFinished).length;
  const filtered = Object.values(filters).some(value => value !== "all");
  function updateFilter(key, value) {
    setFilters(current => ({ ...current, [key]: value, ...(key === "stage" ? { round: "all" } : {}) }));
  }

  return <section className="min-w-0 space-y-6" dir={language === "he" ? "rtl" : "ltr"}>
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="mb-1 text-sm font-medium text-accent">{language === "he" ? league.name : "ASA Basketball League"} <span className="text-muted">· {t("Season")} <bdi>{league.season}</bdi></span></p>
        <h1 className="text-3xl font-bold">{t("League standings")}</h1>
      </div>
      <p className="text-xs text-muted">{t("Data updated")} <time dateTime={leagueUpdatedAt}>{dateLabel(leagueUpdatedAt, language, { hour: "2-digit", minute: "2-digit" })}</time></p>
    </header>

    <dl className="grid grid-cols-3 gap-2 sm:gap-4">
      {[["Teams", leagueTeams.length], ["Completed games", completed], ["Scheduled games", leagueMatches.length - completed]].map(([label, count]) =>
        <div key={label} className="rounded-2xl border border-line bg-surface px-3 py-4 sm:px-5">
          <dt className="text-xs text-muted sm:text-sm">{t(label)}</dt><dd className="mt-1 text-2xl font-bold sm:text-3xl">{count}</dd>
        </div>)}
    </dl>

    {leagueGroups.map(group => <StandingsTable key={`${group.stage}-${group.group}`} group={group} />)}

    <section aria-labelledby="league-schedule-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="league-schedule-heading" className="text-xl font-bold">{t("Game schedule & results")}</h2>
        <span className="text-xs text-muted">{t("All times are Israel time")}</span>
      </div>
      <div className="rounded-2xl border border-line bg-surface p-3 sm:p-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <ScheduleFilter label={t("Team")} value={filters.team} onChange={value => updateFilter("team", value)}>
            <option value="all">{t("All teams")}</option>
            {leagueTeams.map(team => <option key={team.id} value={team.id}>{leagueTeamName({ ...team, teamId: team.id }, language)}</option>)}
          </ScheduleFilter>
          <ScheduleFilter label={t("Stage")} value={filters.stage} onChange={value => updateFilter("stage", value)}>
            <option value="all">{t("All stages")}</option>
            {stages.map(stage => <option key={stage} value={stage}>{leagueStageName(stage, language)}</option>)}
          </ScheduleFilter>
          <ScheduleFilter label={t("Round")} value={filters.round} onChange={value => updateFilter("round", value)}>
            <option value="all">{t("All rounds")}</option>
            {rounds.map(round => <option key={round} value={round}>{t("Round")} {round}</option>)}
          </ScheduleFilter>
          <ScheduleFilter label={t("Status")} value={filters.status} onChange={value => updateFilter("status", value)}>
            <option value="all">{t("All games")}</option><option value="scheduled">{t("Scheduled games")}</option><option value="finished">{t("Completed games")}</option>
          </ScheduleFilter>
        </div>
        <div className="mt-3 flex min-h-11 items-center justify-between gap-3 text-sm">
          <p role="status" className="text-muted">{matches.length} {t("games shown")}</p>
          {filtered && <button type="button" onClick={() => setFilters(defaultFilters)} className="px-2 font-semibold text-accent">{t("Clear filters")}</button>}
        </div>
      </div>
      {matches.length === 0 ? <p className="rounded-2xl border border-line bg-surface p-6 text-center text-muted">{t("No games match these filters.")}</p> :
        [...dates].map(([date, games]) => <section key={date ?? "undated"} className="overflow-hidden rounded-2xl border border-line bg-surface">
          <h3 className="border-b border-line bg-raised px-4 py-3 text-sm font-semibold">
            {date ? <time dateTime={date}>{dateLabel(`${date}T12:00:00Z`, language, { weekday: "long" })}</time> : t("Date to be confirmed")}
          </h3>
          <ul className="divide-y divide-line">{games.map(match => <LeagueMatch key={match.id} match={match} />)}</ul>
        </section>)}
    </section>
  </section>;
}

function StandingsTable({ group }) {
  const { t, language } = usePreferences();
  const groupName = language === "he" ? group.group : group.group.replace("בית", "Group");
  return <div className="overflow-hidden rounded-[20px] border border-line bg-surface">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-4">
      <h2 className="font-bold">{leagueStageName(group.stage, language)} · {groupName}</h2>
      <span className="text-xs text-muted">{t("PF / PA")} · {t("Points for / against")}</span>
    </div>
    <div className="overflow-x-auto" role="region" aria-label={t("League standings, scroll for more statistics")} tabIndex={0}>
      <table className="w-full min-w-[42rem] table-fixed border-collapse text-sm">
        <caption className="sr-only">{t("League standings")} · {groupName}</caption>
        <colgroup><col className="w-12" /><col className="w-48 sm:w-80" />{columns.map(([, , key]) => <col key={key} className={key === "scoringRecord" ? "w-24" : "w-14"} />)}</colgroup>
        <thead><tr className="border-b border-line text-xs text-muted">
          <th scope="col" className="px-2 py-4 text-center">#</th>
          <th scope="col" className="sticky start-0 z-10 bg-surface px-3 py-4 text-start">{t("Team")}</th>
          {columns.map(([label, full, key]) => <th key={key} scope="col" title={t(full)} className="px-2 py-4 text-center"><bdi dir="ltr">{t(label)}</bdi></th>)}
        </tr></thead>
        <tbody>{group.rows.map(team => {
          const afeka = findTeam(team.logoName)?.id === "afeka";
          const background = afeka ? "bg-raised" : "bg-surface";
          return <tr key={team.id} className={`border-b border-line last:border-b-0 ${background}`}>
            <td dir="ltr" className={`px-2 py-4 text-center font-semibold ${afeka ? "text-accent" : "text-muted"}`}>{team.position}</td>
            <th scope="row" className={`sticky start-0 z-10 px-3 py-4 text-start font-semibold ${background}`}>
              <div className="flex min-w-0 items-center gap-3"><TeamLogo name={team.logoName} className="h-9 w-9" /><span className="min-w-0 break-words">{language === "he" ? team.nameHe : team.nameEn}</span></div>
            </th>
            {columns.map(([, , key]) => <td key={key} dir="ltr" className={`px-2 py-4 text-center tabular-nums ${key === "leaguePoints" ? "font-bold text-accent" : ""}`}>
              {key === "scoringRecord" ? `${team.pointsFor} / ${team.pointsAgainst}` : key === "pointDifference" && team[key] > 0 ? `+${team[key]}` : team[key]}
            </td>)}
          </tr>;
        })}</tbody>
      </table>
    </div>
  </div>;
}

function ScheduleFilter({ label, value, onChange, children }) {
  return <label className="flex min-w-0 flex-col gap-1.5 text-xs font-medium text-muted">{label}
    <select value={value} onChange={event => onChange(event.target.value)} className="min-h-11 w-full min-w-0 rounded-lg border border-line bg-surface px-2 py-2 text-sm text-ink">{children}</select>
  </label>;
}

function LeagueMatch({ match }) {
  const { t, language } = usePreferences();
  return <li data-match-id={match.id} className="grid min-w-0 gap-3 p-4 sm:grid-cols-[8rem_minmax(0,1fr)_minmax(8rem,0.6fr)] sm:items-center sm:gap-5">
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted sm:flex-col sm:items-start">
      <span>{leagueStageName(match.stage, language)} · {t("Round")} {match.round}</span>
      <span className="font-medium text-ink">{match.time ? <time dateTime={match.time} dir="ltr">{match.time}</time> : t("Time to be confirmed")}</span>
      <span className={`rounded-full px-2 py-1 text-xs ${match.isFinished ? "bg-raised text-ink" : "bg-accent/10 text-accent"}`}>{t(match.isFinished ? "Completed" : "Scheduled")}</span>
    </div>
    <div className="min-w-0 space-y-2">
      {[[match.home, "Home", match.away], [match.away, "Away", match.home]].map(([team, side, opponent]) => {
        const winner = match.isFinished && team.score != null && opponent.score != null && team.score > opponent.score;
        return <div key={side} className={`flex min-w-0 items-center gap-2 text-sm ${winner ? "font-bold" : "font-medium text-muted"}`}>
          {team.teamId && <TeamLogo name={team.name} className="h-8 w-8" />}
          <span className="min-w-0 flex-1 break-words">{leagueTeamName(team, language)} <span className="text-[10px] font-normal text-muted">({t(side)})</span></span>
          <span dir="ltr" className={`w-8 shrink-0 text-end text-lg tabular-nums ${winner ? "text-accent" : ""}`}>{match.isFinished ? team.score ?? "—" : "—"}</span>
        </div>;
      })}
      {match.technicalResult && <p className="text-xs font-medium text-orange" title={match.technicalResult.reason}>{t("Forfeit")}{language === "he" && ` · ${match.technicalResult.reason}`}</p>}
    </div>
    <div className="min-w-0 border-t border-line pt-2 text-xs text-muted sm:border-t-0 sm:pt-0">
      <p className="break-words font-medium">{match.venue?.name ?? t("Venue to be confirmed")}</p>
      {match.venue?.address && <p className="mt-1 break-words">{match.venue.address}</p>}
    </div>
  </li>;
}
