import { gameShots } from "./gameShots.js";

export const courtGeometry = {
  basket: [7.5, 1.575],
  rimRadius: 1.25,
  paint: { x: 5.05, y: 0, width: 4.9, height: 5.8 },
  cornerX: 0.9,
  cornerY: 2.99,
  threeRadius: 6.75,
};
// The SVG arc's center follows from its endpoints and radius.
const threeCenterY = courtGeometry.cornerY - Math.sqrt(6.75 ** 2 - 6.6 ** 2);
export const insideThreePath =
  "M0.9 0 L0.9 2.99 A6.75 6.75 0 0 0 14.1 2.99 L14.1 0 Z";
// Follow the court's restricted-area semicircle, closing toward the baseline.
export const rimZonePath = "M6.25 0 V1.575 A1.25 1.25 0 0 0 8.75 1.575 V0 Z";
const midAngles = [-180, -54, -18, 18, 54, 180];
const threeAngles = [-180, -30, 30, 180];

// Long wedges are clipped to the court and the relevant shooting area in SVG.
function wedge(start, end) {
  const points = [];
  for (let angle = start; angle < end; angle += 5) points.push(angle);
  points.push(end);
  return `M7.5 1.575 ${points
    .map((angle) => {
      const radians = (angle * Math.PI) / 180;
      return `L${7.5 + 40 * Math.sin(radians)} ${1.575 + 40 * Math.cos(radians)}`;
    })
    .join(" ")} Z`;
}

export const shotZones = [
  { id: "rim", label: "At the rim", area: "rim", anchor: [7.5, 1.55] },
  {
    id: "paint",
    label: "Rest of the paint",
    area: "paint",
    anchor: [7.5, 4.2],
  },
  ...[
    "Left baseline midrange",
    "Left wing midrange",
    "Center midrange",
    "Right wing midrange",
    "Right baseline midrange",
  ].map((label, i) => ({
    id: `mid-${i}`,
    label,
    area: "mid",
    path: wedge(midAngles[i], midAngles[i + 1]),
    anchor: [
      [3, 2],
      [3.8, 5.5],
      [7.5, 7.1],
      [11.2, 5.5],
      [12, 2],
    ][i],
  })),
  {
    id: "corner-left",
    label: "Left corner three",
    area: "three",
    path: "M0 0 H0.9 V2.99 H0 Z",
    anchor: [0.45, 1.5],
    narrow: true,
  },
  ...["Left wing three", "Top three", "Right wing three"].map((label, i) => ({
    id: `three-${i}`,
    label,
    area: "three-above",
    path: wedge(threeAngles[i], threeAngles[i + 1]),
    anchor: [
      [2.2, 8.3],
      [7.5, 10.8],
      [12.8, 8.3],
    ][i],
  })),
  {
    id: "corner-right",
    label: "Right corner three",
    area: "three",
    path: "M14.1 0 H15 V2.99 H14.1 Z",
    anchor: [14.55, 1.5],
    narrow: true,
  },
];

export function shotZoneAt(x, y) {
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    x < 0 ||
    x > 15 ||
    y < 0 ||
    y > 14
  )
    return null;
  const dx = x - 7.5,
    dy = y - 1.575;
  if (
    Math.abs(dx) <= courtGeometry.rimRadius &&
    (dy <= 0 || Math.hypot(dx, dy) <= courtGeometry.rimRadius + 1e-9)
  )
    return "rim";
  if (x >= 5.05 && x <= 9.95 && y <= 5.8) return "paint";
  const insideThree =
    x >= 0.9 &&
    x <= 14.1 &&
    (y <= 2.99 || Math.hypot(dx, y - threeCenterY) <= 6.75);
  const angle = (Math.atan2(dx, dy) * 180) / Math.PI;
  if (insideThree)
    return `mid-${angle <= -54 ? 0 : angle <= -18 ? 1 : angle <= 18 ? 2 : angle <= 54 ? 3 : 4}`;
  if (y <= 2.99) return x < 7.5 ? "corner-left" : "corner-right";
  return `three-${angle <= -30 ? 0 : angle <= 30 ? 1 : 2}`;
}

export function aggregateShotZones(shots = []) {
  const totals = Object.fromEntries(
    shotZones.map((zone) => [zone.id, { makes: 0, attempts: 0 }]),
  );
  for (const shot of gameShots(shots)) {
    const total = totals[shotZoneAt(Number(shot.shot_x), Number(shot.shot_y))];
    total.attempts++;
    if (shot.type.endsWith("_MADE")) total.makes++;
  }
  return shotZones.map((zone) => ({ ...zone, ...totals[zone.id] }));
}

export function zoneColor(makes, attempts) {
  if (!attempts) return "#e2e8f0";
  const ratio = makes / attempts;
  const low = [248, 169, 159],
    high = [116, 204, 155];
  return `rgb(${low.map((value, i) => Math.round(value + (high[i] - value) * ratio)).join(", ")})`;
}
