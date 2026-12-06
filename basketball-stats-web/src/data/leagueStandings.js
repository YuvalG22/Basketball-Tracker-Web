import { AFEKA_NAME_EN, AFEKA_NAME_HE } from "../utils/teamNames";
// Standings and scoring totals from the user-supplied league table.
export const leagueStandings = [
  { id: "afeka", nameEn: AFEKA_NAME_EN, nameHe: AFEKA_NAME_HE, logoName: "Afeka", gamesPlayed: 2, wins: 2, losses: 0, pointsFor: 141, pointsAgainst: 124, leaguePoints: 4 },
  { id: "runi", nameEn: "Reichman University", nameHe: "אוניברסיטת רייכמן", logoName: "Reichman", gamesPlayed: 2, wins: 1, losses: 1, pointsFor: 92, pointsAgainst: 89, leaguePoints: 3 },
  { id: "ariel", nameEn: "Ariel Student Association", nameHe: "אגודת הסטודנטים אריאל", logoName: "Ariel", gamesPlayed: 1, wins: 1, losses: 0, pointsFor: 78, pointsAgainst: 45, leaguePoints: 2 },
  { id: "colman", nameEn: "College of Management Academic Studies", nameHe: "המסלול האקדמי המכללה למינהל", logoName: "College of Management", gamesPlayed: 1, wins: 1, losses: 0, pointsFor: 75, pointsAgainst: 56, leaguePoints: 2 },
  { id: "tau", nameEn: "Tel Aviv University", nameHe: "אוניברסיטת תל-אביב", logoName: "Tel Aviv University", gamesPlayed: 1, wins: 1, losses: 0, pointsFor: 89, pointsAgainst: 72, leaguePoints: 2 },
  { id: "shenkar", nameEn: "Shenkar", nameHe: "שנקר", logoName: "Shenkar", gamesPlayed: 1, wins: 1, losses: 0, pointsFor: 69, pointsAgainst: 58, leaguePoints: 2 },
  { id: "biu", nameEn: "Bar Ilan University", nameHe: "אוניברסיטת בר אילן", logoName: "Bar Ilan", gamesPlayed: 2, wins: 0, losses: 2, pointsFor: 124, pointsAgainst: 145, leaguePoints: 2 },
  { id: "wingate", nameEn: "Levinsky–Wingate Academic Center", nameHe: "המרכז האקדמי לוינסקי וינגייט", logoName: "Wingate", gamesPlayed: 2, wins: 0, losses: 2, pointsFor: 101, pointsAgainst: 149, leaguePoints: 2 },
  { id: "hit", nameEn: "Holon Institute of Technology", nameHe: "מכון טכנולוגי חולון", logoName: "HIT", gamesPlayed: 1, wins: 0, losses: 1, pointsFor: 58, pointsAgainst: 69, leaguePoints: 1 },
  { id: "sce", nameEn: "Sami Shamoon College of Engineering – Ashdod", nameHe: "המכללה האקדמית להנדסה עש סמי שמעון אשדוד", logoName: "SCE", gamesPlayed: 1, wins: 0, losses: 1, pointsFor: 0, pointsAgainst: 20, leaguePoints: 0 },
].map(team => ({ ...team, pointDifference: team.pointsFor - team.pointsAgainst }));
