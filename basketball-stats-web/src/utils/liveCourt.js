import { gameShots } from "./gameShots.js";

const points = { TWO_MADE: 2, THREE_MADE: 3, FT_MADE: 1 };
const labels = {
  TWO_MADE: "2PT made",
  TWO_MISS: "2PT missed",
  THREE_MADE: "3PT made",
  THREE_MISS: "3PT missed",
  FT_MADE: "Free throw made",
  FT_MISS: "Free throw missed",
  REB_OFF: "Offensive rebound",
  REB_DEF: "Defensive rebound",
  REB_O: "Offensive rebound",
  REB_D: "Defensive rebound",
  AST: "Assist",
  STL: "Steal",
  TOV: "Turnover",
  BLK: "Block",
  PF: "Personal foul",
  PF_DRAWN: "Foul drawn",
  TECH_PLAYER: "Technical foul (player)",
  TECH_BENCH: "Technical foul (bench)",
  TECH_COACH: "Technical foul (coach)",
  SUB_IN: "Substitution in",
  SUB_OUT: "Substitution out",
  PERIOD_START: "Period start",
  PERIOD_END: "Period end",
};

export function courtEventLabel(type = "") {
  const base = type.replace(/^OPP_/, "");
  return labels[base] ?? base.replaceAll("_", " ");
}

// Use the recorder's fixed team-relative orientation, not an inferred game direction.
export function courtShotPosition(event) {
  if (!gameShots([event]).length) return null;
  const x = Number(event.shot_x),
    y = Number(event.shot_y);
  return event.type.startsWith("OPP_") ? [28 - y, x] : [y, 15 - x];
}

function timestamp(value) {
  if (value == null) return 0;
  const number = Number(value);
  return Number.isFinite(number) ? number : Date.parse(value) || 0;
}

export function compareCourtEvents(a, b) {
  const chronological =
    Number(a.period) - Number(b.period) ||
    Number(b.clock_sec_remaining) - Number(a.clock_sec_remaining) ||
    timestamp(a.created_at) - timestamp(b.created_at);
  if (chronological) return chronological;
  if (/^\d+$/.test(a.local_id) && /^\d+$/.test(b.local_id)) {
    const left = BigInt(a.local_id),
      right = BigInt(b.local_id);
    if (left !== right) return left < right ? -1 : 1;
  }
  return String(a.id ?? "").localeCompare(String(b.id ?? ""));
}

export function buildCourtFrames(events = [], players = []) {
  let possession = null;
  let teamScore = 0,
    opponentScore = 0;
  let foulPeriod,
    teamFouls = 0,
    opponentFouls = 0;
  const onCourt = new Map();
  const seen = new Set();
  return events
    .filter((event) => {
      if (
        event.is_deleted ||
        event.sync_status === "PENDING_DELETE" ||
        event.sync_status === "DELETED"
      )
        return false;
      if (event.id != null) {
        if (seen.has(String(event.id))) return false;
        seen.add(String(event.id));
      }
      return true;
    })
    .sort(compareCourtEvents)
    .map((event, index) => {
      const opponent = event.type?.startsWith("OPP_") ?? false;
      const base = (event.type ?? "").replace(/^OPP_/, "");
      if (Number(event.period) !== foulPeriod) {
        foulPeriod = Number(event.period);
        teamFouls = 0;
        opponentFouls = 0;
        possession = null;
      }
      if (base === "PF" || base === "TECH_PLAYER") {
        if (opponent) opponentFouls++;
        else teamFouls++;
      }
      const side = opponent ? "opponent" : "team";
      if (["REB_OFF", "REB_DEF", "REB_O", "REB_D", "STL"].includes(base))
        possession = side;
      else if (["TOV", "TWO_MADE", "THREE_MADE"].includes(base))
        possession = opponent ? "team" : "opponent";
      else if (!["AST", "SUB_IN", "SUB_OUT"].includes(base)) possession = null;
      if (opponent) opponentScore += points[base] ?? 0;
      else teamScore += points[base] ?? 0;
      // Reconstruct from current events: snapshots can predate edits/deletions.
      const playerId = event.player_remote_id ?? event.player_id;
      const player =
        playerId == null
          ? null
          : players.find(
              (player) =>
                String(player.player_id ?? player.id) === String(playerId),
            );
      const name = event.player_name ?? player?.player_name ?? player?.name;
      const number =
        event.player_number ?? player?.player_number ?? player?.number;
      const personKey = playerId ?? (name ? `name:${name}` : null);
      if (base === "SUB_IN" && personKey != null)
        onCourt.set(personKey, { name, number });
      if (base === "SUB_OUT" && personKey != null) onCourt.delete(personKey);
      return {
        key: String(event.id ?? `event-${index}`),
        event,
        label: courtEventLabel(event.type),
        opponent,
        system: base === "PERIOD_START" || base === "PERIOD_END",
        name,
        number,
        position: courtShotPosition(event),
        made: base.endsWith("_MADE"),
        possession,
        teamScore,
        opponentScore,
        teamFouls,
        opponentFouls,
        onCourt: [...onCourt.values()],
      };
    });
}

export function shotRebound(frames, shot) {
  if (!shot || !/^(OPP_)?(TWO|THREE|FT)_MISS$/.test(shot.event.type)) return null;
  const isRebound = frame => /^(OPP_)?REB_(OFF|DEF|O|D)$/.test(frame.event.type);
  const samePeriod = frame => Number(frame.event.period) === Number(shot.event.period);
  const group = shot.event.action_group_id;
  if (group) return frames.find(frame => samePeriod(frame) && frame.event.action_group_id === group && isRebound(frame)) ?? null;
  // Older feeds have no action groups. Only match the immediate follow-up play,
  // allowing a recorded block or administrative substitutions in between.
  const index = frames.findIndex(frame => frame.key === shot.key);
  if (index < 0) return null;
  for (const frame of frames.slice(index + 1)) {
    if (!samePeriod(frame)) break;
    if (isRebound(frame)) return frame;
    if (!/^(OPP_)?(BLK|SUB_IN|SUB_OUT)$/.test(frame.event.type)) break;
  }
  return null;
}

// Small perspective camera: world units are metres; height is independent of the floor.
export function shotArc(frame, angle, overhead) {
  if (!frame.position) return null;
  const [x, y] = frame.position,
    target = frame.opponent ? 26.425 : 1.575;
  return Array.from({ length: 41 }, (_, i) => {
    const t = i / 40;
    const point = projectCourtPoint(
      [
        x + (target - x) * t,
        y + (7.5 - y) * t,
        16 * t * (1 - t) + (overhead ? 0 : 3.05 * t),
      ],
      angle,
      overhead,
    );
    return `${i ? "L" : "M"}${point.join(",")}`;
  }).join(" ");
}

// The ball's shadow stays on the floor as the shot rises toward the rim.
export function shotFloorPath(frame, angle, overhead) {
  if (!frame.position) return null;
  const [x, y] = frame.position,
    target = frame.opponent ? 26.425 : 1.575;
  return Array.from({ length: 41 }, (_, i) => {
    const t = i / 40;
    const point = projectCourtPoint(
      [x + (target - x) * t, y + (7.5 - y) * t],
      angle,
      overhead,
    );
    return `${i ? "L" : "M"}${point.join(",")}`;
  }).join(" ");
}

export function projectCourtPoint(
  [x, y, z = 0],
  angle = -0.18,
  overhead = false,
) {
  if (overhead) return [480 + (x - 14) * 29, 260 + (y - 7.5) * 29 - z * 12];
  const dx = x - 14,
    dy = y - 7.5;
  const rotatedX = dx * Math.cos(angle) - dy * Math.sin(angle);
  const rotatedY = dx * Math.sin(angle) + dy * Math.cos(angle);
  const depth = 1 + rotatedY * 0.018;
  return [
    480 + (rotatedX * 25) / depth,
    265 + (rotatedY * 12 - z * 26) / depth,
  ];
}
