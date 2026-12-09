import { useEffect, useId, useRef } from "react";
import { usePreferences } from "../preferences/context";
import { projectCourtPoint, shotArc, shotFloorPath } from "../utils/liveCourt";

const circle = (x, y, radius, z = 0, start = 0, end = Math.PI * 2) =>
  Array.from({ length: 65 }, (_, index) => {
    const angle = start + ((end - start) * index) / 64;
    return [x + radius * Math.cos(angle), y + radius * Math.sin(angle), z];
  });

// A fixed plank pattern keeps the parquet stable when seeking or changing views.
const planks = Array.from({ length: 32 }, (_, row) =>
  Array.from({ length: 9 }, (_, column) => {
    const start = column * 3.8 - (row % 3) * 1.27;
    const x = Math.max(0, start),
      end = Math.min(28, start + 3.8);
    return end > x
      ? {
          x,
          end,
          y: (row * 15) / 32,
          bottom: ((row + 1) * 15) / 32,
          shade: 62 + ((row * 17 + column * 11) % 13),
        }
      : null;
  }).filter(Boolean),
).flat();

function BasketNet({ x, y, overhead }) {
  const sides = 12;
  const radii = [1, 0.96, 0.83, 0.67, 0.6];
  // Staggered knots join adjacent cords into diamonds around an open sleeve.
  // From above, its smaller opening sits inside the rim; in perspective it hangs below.
  const knot = (row, column) => {
    const angle = ((column + (row % 2) / 2) * Math.PI * 2) / sides;
    const depth = row / (radii.length - 1);
    return [
      x + Math.cos(angle) * 12 * radii[row],
      y + depth * (overhead ? 1.5 : 15) + Math.sin(angle) * (overhead ? 13 : 5) * radii[row],
    ];
  };
  const cords = { back: [], front: [] };
  for (let row = 0; row < radii.length - 1; row += 1) {
    for (let column = 0; column < sides; column += 1) {
      const start = knot(row, column);
      for (const neighbor of [column, column + (row % 2 ? 1 : -1)]) {
        const end = knot(row + 1, neighbor);
        const angle = ((column + (row % 2) / 2) * Math.PI * 2) / sides;
        cords[Math.sin(angle) < 0 ? "back" : "front"].push(`M${start.join(",")}L${end.join(",")}`);
      }
    }
  }
  return (
    <g className="live-court-net" fill="none" strokeLinecap="round" strokeLinejoin="round">
      {["back", "front"].map((side) => (
        <g key={side} opacity={side === "back" ? 0.5 : 0.95}>
          <path d={cords[side].join(" ")} stroke="#615746" strokeWidth="1.15" strokeOpacity=".45" />
          <path d={cords[side].join(" ")} stroke="#fffbed" strokeWidth=".65" />
        </g>
      ))}
      <ellipse cx={x} cy={y + (overhead ? 1.5 : 15)} rx="7.2" ry={overhead ? 7.8 : 3} stroke="#fffbed" strokeWidth=".65" opacity=".8" />
    </g>
  );
}

export default function CourtScene({
  shot,
  possession,
  angle,
  overhead,
  reduced,
}) {
  const { t } = usePreferences();
  const id = `court-${useId().replaceAll(":", "")}`;
  const paint = (name) => `url(#${id}-${name})`;
  const project = (point) => projectCourtPoint(point, angle, overhead);
  const path = (points, close = false) =>
    points
      .map((point, index) => `${index ? "L" : "M"}${project(point).join(",")}`)
      .join(" ") + (close ? " Z" : "");
  const floor = path(
    [
      [0, 0],
      [28, 0],
      [28, 15],
      [0, 15],
    ],
    true,
  );
  const surround = path(
    [
      [-0.9, -0.9],
      [28.9, -0.9],
      [28.9, 15.9],
      [-0.9, 15.9],
    ],
    true,
  );
  const selected = shot?.frame;
  const arc = selected?.position ? shotArc(selected, angle, overhead) : null;
  const floorPath = selected?.position
    ? shotFloorPath(selected, angle, overhead)
    : null;
  const motion = useRef(null);
  const shadowMotion = useRef(null);
  useEffect(() => {
    motion.current?.beginElement?.();
    shadowMotion.current?.beginElement?.();
  }, [shot?.startedAt, selected?.key, arc, reduced]);
  return (
    <svg
      className="live-court-court"
      viewBox={overhead ? "48 16 864 488" : "0 0 960 520"}
      role="img"
      aria-label={t("Basketball court showing recorded shot locations")}
    >
      <defs>
        <linearGradient id={`${id}-wood`} x2="0.1" y2="1">
          <stop stopColor="#ecd3a2" />
          <stop offset=".5" stopColor="#d9b987" />
          <stop offset="1" stopColor="#e7c999" />
        </linearGradient>
        <linearGradient id={`${id}-surround`} x2="0" y2="1">
          <stop stopColor="#d66a3d" />
          <stop offset=".55" stopColor="#bf4c27" />
          <stop offset="1" stopColor="#d26a3b" />
        </linearGradient>
        <radialGradient id={`${id}-light`}>
          <stop stopColor="#fff8dc" stopOpacity=".2" />
          <stop offset="1" stopColor="#5d3214" stopOpacity=".12" />
        </radialGradient>
        <linearGradient id={`${id}-possession`} x1={possession === "team" ? "1" : "0"} x2={possession === "team" ? "0" : "1"} y1="0" y2="0">
          <stop stopColor="#40382c" stopOpacity=".08"/>
          <stop offset="1" stopColor="#40382c" stopOpacity=".38"/>
        </linearGradient>
        <filter id={`${id}-grain`} x="0" y="0" width="100%" height="100%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency=".5 .025"
            numOctaves="2"
            seed="8"
          />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <filter
          id={`${id}-shadow`}
          x="-80%"
          y="-80%"
          width="260%"
          height="260%"
        >
          <feDropShadow
            dx="3"
            dy="5"
            stdDeviation="3"
            floodColor="#332410"
            floodOpacity=".45"
          />
        </filter>
        <filter
          id={`${id}-floor-shadow`}
          x="-10%"
          y="-10%"
          width="120%"
          height="130%"
        >
          <feDropShadow dx="0" dy="8" stdDeviation="7" floodOpacity=".55" />
        </filter>
        <filter
          id={`${id}-arc-shadow`}
          x="-20%"
          y="-20%"
          width="140%"
          height="140%"
        >
          <feDropShadow
            dx="1"
            dy="3"
            stdDeviation="2"
            floodColor="#36230e"
            floodOpacity=".45"
          />
        </filter>
        <filter id={`${id}-shot-floor-shadow`} filterUnits="userSpaceOnUse" x="0" y="0" width="960" height="520">
          <feGaussianBlur stdDeviation="1.2" />
        </filter>
        <filter
          id={`${id}-ball-floor-shadow`}
          x="-100%"
          y="-100%"
          width="300%"
          height="300%"
        >
          <feGaussianBlur stdDeviation="2.5" />
        </filter>
        <clipPath id={`${id}-floor`}>
          <path d={floor} />
        </clipPath>
        <clipPath id={`${id}-surround-clip`}>
          <path d={surround} />
        </clipPath>
      </defs>
      <g filter={paint("floor-shadow")}>
        {overhead ? (
          <rect
            x="48"
            y="16"
            width="864"
            height="488"
            rx="24"
            fill={paint("surround")}
            stroke="#a85231"
            strokeWidth="1.5"
          />
        ) : (
          <path
            d={surround}
            fill={paint("surround")}
            stroke="#a85231"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        )}
        <g
          clipPath={paint("surround-clip")}
          opacity=".14"
          stroke="#702b17"
          strokeWidth=".6"
        >
          {Array.from({ length: 35 }, (_, row) => (
            <path
              key={row}
              d={path([
                [-1, row * 0.5 - 1],
                [29, row * 0.5 - 1],
              ])}
            />
          ))}
        </g>
        <path d={floor} fill={paint("wood")} />
        <g clipPath={paint("floor")}>
          {planks.map((plank, index) => (
            <path
              key={index}
              d={path(
                [
                  [plank.x, plank.y],
                  [plank.end, plank.y],
                  [plank.end, plank.bottom],
                  [plank.x, plank.bottom],
                ],
                true,
              )}
              fill={`hsl(36 43% ${plank.shade}%)`}
              fillOpacity=".38"
              stroke="#846031"
              strokeOpacity=".1"
              strokeWidth=".5"
            />
          ))}
          <rect
            width="960"
            height="520"
            filter={paint("grain")}
            opacity=".06"
          />
          <path d={floor} fill={paint("light")} />
        </g>
        <g
          stroke="#fff1cd"
          strokeWidth="2.1"
          fill="none"
          strokeLinejoin="round"
        >
          <path d={floor} />
          <path
            d={path([
              [14, 0],
              [14, 15],
            ])}
          />
          <path d={path(circle(14, 7.5, 1.8))} />
          {[false, true].map((right) => {
            const line = (points) =>
              path(points.map(([x, y, z = 0]) => [right ? 28 - x : x, y, z]));
            return (
              <g key={String(right)}>
                <path
                  d={line([
                    [0, 5.05],
                    [5.8, 5.05],
                    [5.8, 9.95],
                    [0, 9.95],
                  ])}
                />
                <path
                  d={line([
                    [0, 5.05],
                    [5.8, 5.05],
                    [5.8, 5.7],
                    [0, 5.7],
                  ])}
                  fill={paint("surround")}
                />
                <path
                  d={line([
                    [0, 9.3],
                    [5.8, 9.3],
                    [5.8, 9.95],
                    [0, 9.95],
                  ])}
                  fill={paint("surround")}
                />
                <path
                  d={line(circle(5.8, 7.5, 1.8, 0, -Math.PI / 2, Math.PI / 2))}
                />
                <path
                  d={line(circle(5.8, 7.5, 1.8, 0, Math.PI / 2, Math.PI * 1.5))}
                  strokeDasharray="7 7"
                  opacity=".7"
                />
                <path
                  d={line([
                    [0, 0.9],
                    [2.99, 0.9],
                  ])}
                />
                <path
                  d={line([
                    [0, 14.1],
                    [2.99, 14.1],
                  ])}
                />
                <path d={line(circle(1.575, 7.5, 6.75, 0, -1.36, 1.36))} />
                <path
                  d={line(
                    circle(1.575, 7.5, 1.25, 0, -Math.PI / 2, Math.PI / 2),
                  )}
                  strokeDasharray="19 14"
                />
                {[1.8, 2.7, 3.6, 4.5].map((x) => (
                  <path
                    key={x}
                    d={
                      line([
                        [x, 4.9],
                        [x, 5.05],
                      ]) +
                      " " +
                      line([
                        [x, 9.95],
                        [x, 10.1],
                      ])
                    }
                  />
                ))}
              </g>
            );
          })}
        </g>
      </g>
      {possession && (
        <path
          className="possession-highlight"
          d={path(
            [
              [0, 0],
              [13.2, 0],
              [15.1, 7.5],
              [13.2, 15],
              [0, 15],
            ].map(([x, y]) => [possession === "team" ? 28 - x : x, y]),
            true,
          )}
          fill={paint("possession")}
          clipPath={paint("floor")}
        />
      )}
      {floorPath &&
        (() => {
          const [x, y] = reduced
            ? project([selected.opponent ? 26.425 : 1.575, 7.5])
            : [0, 0];
          return (
            <g clipPath={paint("floor")} aria-hidden="true">
              <path
                className="live-shot-floor-shadow"
                d={floorPath}
                fill="none"
                stroke="#4b321c"
                strokeWidth="4"
                strokeLinecap="round"
                opacity=".3"
                filter={paint("shot-floor-shadow")}
              />
              <g
                key={`shadow-${selected.key}-${shot.startedAt}-${overhead}-${angle}`}
                transform={`translate(${x} ${y})`}
              className={`live-court-ball-floor-shadow ${reduced ? "" : "live-shot-in-flight"}`}
              >
                {!reduced && (
                  <animateMotion
                    ref={shadowMotion}
                    begin="indefinite"
                    dur="1s"
                    path={floorPath}
                    fill="freeze"
                    calcMode="linear"
                  />
                )}
                <ellipse
                  rx="13"
                  ry={overhead ? 9 : 5}
                  fill="#35200e"
                  opacity=".24"
                  filter={paint("ball-floor-shadow")}
                />
              </g>
            </g>
          );
        })()}
      {[false, true].map((right) => {
        const flip = ([x, y, z = 0]) => [right ? 28 - x : x, y, z];
        const line = (points) => path(points.map(flip));
        const [x, y] = project(flip([1.575, 7.5, overhead ? 0 : 3.05]));
        return (
          <g key={String(right)} filter={paint("shadow")}>
            <path
              d={line([
                [-0.75, 6.9],
                [-0.3, 6.9],
                [-0.3, 8.1],
                [-0.75, 8.1],
              ])}
              fill="#242a2c"
              stroke="#151919"
              strokeWidth="3"
            />
            <path
              d={line([
                [-0.45, 7.5],
                [0.8, 6.7, overhead ? 0 : 3.05],
                [0.8, 8.3, overhead ? 0 : 3.05],
                [-0.45, 7.5],
              ])}
              stroke="#737a7a"
              strokeWidth="4"
              fill="none"
            />
            {overhead ? (
              <>
                <path
                  d={line([
                    [0.8, 6.35],
                    [0.8, 8.65],
                  ])}
                  stroke="#fffdf3"
                  strokeWidth="7"
                />
                <path
                  d={line([
                    [0.8, 7.5],
                    [1.15, 7.5],
                  ])}
                  stroke="#e6e1d0"
                  strokeWidth="6"
                />
              </>
            ) : (
              <path
                d={
                  line([
                    [0.8, 6.6, 2.9],
                    [0.8, 8.4, 2.9],
                    [0.8, 8.4, 3.95],
                    [0.8, 6.6, 3.95],
                  ]) + " Z"
                }
                fill="#ffffff33"
                stroke="#fffdf3"
                strokeWidth="3"
              />
            )}
            <BasketNet x={x} y={y} overhead={overhead} />
            <ellipse
              cx={x}
              cy={y}
              rx="12"
              ry={overhead ? 13 : 5}
              fill="none"
              stroke="#b73e24"
              strokeWidth="4"
            />
          </g>
        );
      })}
      {arc && (
        <path
          className="live-shot-arc"
          d={arc}
          fill="none"
          stroke="#fffdf5"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray="10 10"
          filter={paint("arc-shadow")}
        />
      )}
      {selected?.position && (() => {
        const [startX, startY] = project(selected.position);
        const [rimX, rimY] = project([selected.opponent ? 26.425 : 1.575, 7.5, overhead ? 0 : 3.05]);
        return <g key={`outcome-${selected.key}-${shot.startedAt}`}>
          <circle className="live-shot-origin" cx={startX} cy={startY} r="5" fill="#fffdf5" filter={paint("arc-shadow")}/>
          <g className={`live-shot-marker ${selected.made ? "shot-made" : "shot-missed"} ${reduced ? "" : "shot-flight"}`} transform={`translate(${rimX} ${rimY - 22})`}>
            <title>{t(selected.label)}</title>
            <path d={selected.made ? "M-10,0 L-3,8 L12,-10" : "M-9,-9 L9,9 M9,-9 L-9,9"} fill="none" stroke="#fffdf5" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round"/>
            <path d={selected.made ? "M-10,0 L-3,8 L12,-10" : "M-9,-9 L9,9 M9,-9 L-9,9"} fill="none" stroke={selected.made ? "#17803d" : "#e01922"} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round"/>
          </g>
        </g>;
      })()}
      {selected?.position &&
        (() => {
          const [x, y] = reduced
            ? project([
                selected.opponent ? 26.425 : 1.575,
                7.5,
                overhead ? 0 : 3.05,
              ])
            : [0, 0];
          return (
            <g
              key={`${selected.key}-${shot.startedAt}-${overhead}-${angle}`}
              transform={`translate(${x} ${y})`}
              className={`live-court-recorded-ball ${reduced ? "" : "live-shot-in-flight"}`}
            >
              {!reduced && (
                <animateMotion
                  ref={motion}
                  begin="indefinite"
                  dur="1s"
                  path={arc}
                  fill="freeze"
                  calcMode="linear"
                />
              )}
              <title>{t("Recorded shot location")}</title>
              <circle r="5" fill="#fffdf5" filter={paint("arc-shadow")} />
            </g>
          );
        })()}
    </svg>
  );
}
