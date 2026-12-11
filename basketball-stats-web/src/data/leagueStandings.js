import snapshot from "./league.json";
import { englishTeamName, AFEKA_NAME_HE } from "../utils/teamNames";
import { findTeam } from "../utils/teamLogos";

// Preserve published positions and points, including forfeits and tie-breaks.
// Replace league.json to publish a newer snapshot.
export const league = snapshot.league;
export const leagueUpdatedAt = snapshot.updatedAt;
export const leagueTeams = snapshot.teams;
export const leagueMatches = snapshot.matches;
export const leagueGroups = snapshot.standings.map(group => ({
  ...group,
  rows: group.rows.map(row => ({
    ...row,
    id: row.teamId,
    nameHe: findTeam(row.name)?.id === "afeka" ? AFEKA_NAME_HE : row.name,
    nameEn: englishTeamName(row.name),
    logoName: row.name,
    gamesPlayed: row.played,
    pointDifference: row.difference,
  })),
}));
export const leagueStandings = leagueGroups.flatMap(group => group.rows);

export function leagueStageName(stage, language) {
  if (language === "he") return stage;
  return ({ "ליגה סדירה": "Regular season", "פלייאוף": "Playoffs" })[stage] ?? stage;
}

export function leagueTeamName(team, language) {
  if (team.teamId) {
    if (language === "he") return findTeam(team.name)?.id === "afeka" ? AFEKA_NAME_HE : team.name;
    return englishTeamName(team.name);
  }
  const seed = team.name?.match(/^(\d+)(?:st|nd|rd|th) \(בית (\d+), ליגה סדירה\)$/);
  if (seed) return language === "he" ? `מקום ${seed[1]} · בית ${seed[2]}` : `Seed ${seed[1]} · Group ${seed[2]}`;
  const semifinal = team.name?.match(/^1st \(Semi-finals, משחק (\d+), פלייאוף\)$/);
  if (semifinal) return language === "he" ? `מנצחת חצי גמר ${semifinal[1]}` : `Semi-final ${semifinal[1]} winner`;
  return team.name;
}

export function filterLeagueMatches(matches, { team = "all", stage = "all", round = "all", status = "all" } = {}) {
  return matches.filter(match =>
    (team === "all" || match.home.teamId === team || match.away.teamId === team) &&
    (stage === "all" || match.stage === stage) &&
    (round === "all" || String(match.round) === round) &&
    (status === "all" || (status === "finished" ? match.isFinished : !match.isFinished))
  ).sort((a, b) => `${a.date ?? "9999"}T${a.time ?? "23:59"}`.localeCompare(`${b.date ?? "9999"}T${b.time ?? "23:59"}`) || (a.number ?? 0) - (b.number ?? 0));
}
