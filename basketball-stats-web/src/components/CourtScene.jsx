import { useEffect, useId, useRef } from "react";
import { usePreferences } from "../preferences/context";
import { projectCourtPoint, shotArc } from "../utils/liveCourt";

const circle = (x, y, radius, z = 0, start = 0, end = Math.PI * 2) => Array.from({ length: 65 }, (_, index) => {
  const angle = start + (end - start) * index / 64;
  return [x + radius * Math.cos(angle), y + radius * Math.sin(angle), z];
});

// A fixed plank pattern keeps the parquet stable when seeking or changing views.
const planks = Array.from({ length: 32 }, (_, row) => Array.from({ length: 9 }, (_, column) => {
  const start = column * 3.8 - (row % 3) * 1.27;
  const x = Math.max(0, start), end = Math.min(28, start + 3.8);
  return end > x ? { x, end, y: row * 15 / 32, bottom: (row + 1) * 15 / 32, shade: 62 + ((row * 17 + column * 11) % 13) } : null;
}).filter(Boolean)).flat();

export default function CourtScene({ shot, possession, angle, overhead, team, opponent, reduced }) {
  const { t } = usePreferences();
  const id = `court-${useId().replaceAll(":", "")}`;
  const paint = name => `url(#${id}-${name})`;
  const project = point => projectCourtPoint(point, angle, overhead);
  const path = (points, close = false) => points.map((point, index) => `${index ? "L" : "M"}${project(point).join(",")}`).join(" ") + (close ? " Z" : "");
  const floor = path([[0, 0], [28, 0], [28, 15], [0, 15]], true);
  const surround = path([[-0.9, -0.9], [28.9, -0.9], [28.9, 15.9], [-0.9, 15.9]], true);
  const selected = shot?.frame;
  const arc = selected?.position ? shotArc(selected, angle, overhead) : null;
  const motion = useRef(null);
  useEffect(() => { motion.current?.beginElement?.(); }, [shot?.startedAt, selected?.key, arc, reduced]);
  return <svg className="live-court-court" viewBox="0 0 960 520" role="img" aria-label={t("Basketball court showing recorded shot locations")}>
    <defs>
      <linearGradient id={`${id}-wood`} x2="0.1" y2="1"><stop stopColor="#ecd3a2"/><stop offset=".5" stopColor="#d9b987"/><stop offset="1" stopColor="#e7c999"/></linearGradient>
      <linearGradient id={`${id}-surround`} x2="0" y2="1"><stop stopColor="#d66a3d"/><stop offset=".55" stopColor="#bf4c27"/><stop offset="1" stopColor="#d26a3b"/></linearGradient>
      <radialGradient id={`${id}-ball`} cx=".3" cy=".25" r=".8"><stop stopColor="#ffb452"/><stop offset=".55" stopColor="#ee7624"/><stop offset="1" stopColor="#b43b10"/></radialGradient>
      <radialGradient id={`${id}-light`}><stop stopColor="#fff8dc" stopOpacity=".2"/><stop offset="1" stopColor="#5d3214" stopOpacity=".12"/></radialGradient>
      <filter id={`${id}-grain`} x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".5 .025" numOctaves="2" seed="8"/><feColorMatrix type="saturate" values="0"/></filter>
      <filter id={`${id}-shadow`} x="-80%" y="-80%" width="260%" height="260%"><feDropShadow dx="3" dy="5" stdDeviation="3" floodColor="#332410" floodOpacity=".45"/></filter>
      <filter id={`${id}-floor-shadow`} x="-10%" y="-10%" width="120%" height="130%"><feDropShadow dx="0" dy="8" stdDeviation="7" floodOpacity=".55"/></filter>
      <clipPath id={`${id}-floor`}><path d={floor}/></clipPath>
      <clipPath id={`${id}-surround-clip`}><path d={surround}/></clipPath>
    </defs>
    <rect width="960" height="520" fill="#131311"/>
    <g filter={paint("floor-shadow")}>
      {overhead ? <rect x="48" y="16" width="864" height="488" rx="24" fill={paint("surround")} stroke="#a85231" strokeWidth="1.5"/> : <path d={surround} fill={paint("surround")} stroke="#a85231" strokeWidth="1.5" strokeLinejoin="round"/>}
      <g clipPath={paint("surround-clip")} opacity=".14" stroke="#702b17" strokeWidth=".6">
        {Array.from({ length: 35 }, (_, row) => <path key={row} d={path([[-1, row * .5 - 1], [29, row * .5 - 1]])}/>)}
      </g>
      <path d={floor} fill={paint("wood")}/>
      <g clipPath={paint("floor")}>
        {planks.map((plank, index) => <path key={index} d={path([[plank.x, plank.y], [plank.end, plank.y], [plank.end, plank.bottom], [plank.x, plank.bottom]], true)} fill={`hsl(36 43% ${plank.shade}%)`} fillOpacity=".38" stroke="#846031" strokeOpacity=".1" strokeWidth=".5"/>)}
        <rect width="960" height="520" filter={paint("grain")} opacity=".06"/>
        <path d={floor} fill={paint("light")}/>
      </g>
      <g stroke="#fff1cd" strokeWidth="2.1" fill="none" strokeLinejoin="round">
        <path d={floor}/><path d={path([[14, 0], [14, 15]])}/><path d={path(circle(14, 7.5, 1.8))}/>
        {[false, true].map(right => {
          const line = points => path(points.map(([x, y, z = 0]) => [right ? 28 - x : x, y, z]));
          return <g key={String(right)}>
            <path d={line([[0, 5.05], [5.8, 5.05], [5.8, 9.95], [0, 9.95]])}/>
            <path d={line([[0, 5.05], [5.8, 5.05], [5.8, 5.7], [0, 5.7]])} fill={paint("surround")}/>
            <path d={line([[0, 9.3], [5.8, 9.3], [5.8, 9.95], [0, 9.95]])} fill={paint("surround")}/>
            <path d={line(circle(5.8, 7.5, 1.8, 0, -Math.PI / 2, Math.PI / 2))}/>
            <path d={line(circle(5.8, 7.5, 1.8, 0, Math.PI / 2, Math.PI * 1.5))} strokeDasharray="7 7" opacity=".7"/>
            <path d={line([[0, .9], [2.99, .9]])}/><path d={line([[0, 14.1], [2.99, 14.1]])}/>
            <path d={line(circle(1.575, 7.5, 6.75, 0, -1.36, 1.36))}/>
            <path d={line(circle(1.575, 7.5, 1.25, 0, -Math.PI / 2, Math.PI / 2))} strokeDasharray="19 14"/>
            {[1.8, 2.7, 3.6, 4.5].map(x => <path key={x} d={line([[x, 4.9], [x, 5.05]]) + " " + line([[x, 9.95], [x, 10.1]])}/>)}
          </g>;
        })}
      </g>
    </g>
    {[[4.4, team], [23.6, opponent]].map(([x, name]) => {
      const [px, py] = project([x, 12.1]);
      return <text key={x} x={px} y={py} textAnchor="middle" fill="#815132" opacity=".6" fontSize="12" fontWeight="700" letterSpacing="1">{name}</text>;
    })}
    {possession && <path className="possession-highlight" d={path([[possession === 'team' ? 0 : 14,0],[possession === 'team' ? 14 : 28,0],[possession === 'team' ? 14 : 28,15],[possession === 'team' ? 0 : 14,15]],true)} fill={possession === 'team' ? '#287b5d' : '#e04e31'} opacity=".16"/>}
    {[false, true].map(right => {
      const flip = ([x, y, z = 0]) => [right ? 28 - x : x, y, z];
      const line = points => path(points.map(flip));
      const [x, y] = project(flip([1.575, 7.5, overhead ? 0 : 3.05]));
      return <g key={String(right)} filter={paint("shadow")}>
        <path d={line([[-.75, 6.9], [-.3, 6.9], [-.3, 8.1], [-.75, 8.1]])} fill="#242a2c" stroke="#151919" strokeWidth="3"/>
        <path d={line([[-.45, 7.5], [.8, 6.7, overhead ? 0 : 3.05], [.8, 8.3, overhead ? 0 : 3.05], [-.45, 7.5]])} stroke="#737a7a" strokeWidth="4" fill="none"/>
        {overhead ? <>
          <path d={line([[.8, 6.35], [.8, 8.65]])} stroke="#fffdf3" strokeWidth="7"/>
          <path d={line([[.8, 7.5], [1.15, 7.5]])} stroke="#e6e1d0" strokeWidth="6"/>
        </> : <path d={line([[.8, 6.6, 2.9], [.8, 8.4, 2.9], [.8, 8.4, 3.95], [.8, 6.6, 3.95]]) + " Z"} fill="#ffffff33" stroke="#fffdf3" strokeWidth="3"/>}
        <ellipse cx={x} cy={y} rx="12" ry={overhead ? 13 : 5} fill="none" stroke="#b73e24" strokeWidth="4"/>
        <ellipse cx={x} cy={y + (overhead ? 1 : 6)} rx="9" ry={overhead ? 11 : 6} fill="#fdf3cd22" stroke="#fff8dd" strokeWidth="1.7"/>
        {[-7, -3, 3, 7].map(offset => <path key={offset} d={`M${x + offset},${y - (overhead ? 9 : 0)}q${-offset * .2},7 ${-offset * .15},${overhead ? 20 : 10}`} stroke="#fff8dd" strokeWidth="1" fill="none"/>)}
      </g>;
    })}
    {arc && <path className="live-shot-arc" d={arc} fill="none" stroke={selected.made ? "#177b42" : "#ba3025"} strokeWidth="3" strokeDasharray={selected.made ? undefined : "7 5"}/> }
    {selected?.position && (() => {
      const [x, y] = reduced ? project([selected.opponent ? 26.425 : 1.575, 7.5, overhead ? 0 : 3.05]) : [0,0];
      return <g key={`${selected.key}-${shot.startedAt}-${overhead}-${angle}`} transform={`translate(${x} ${y})`} className="live-court-recorded-ball">
        {!reduced && <animateMotion ref={motion} begin="indefinite" dur="1s" path={arc} fill="freeze" calcMode="paced"/>}
        <title>{t("Recorded shot location")}</title>
        <ellipse cx="2" cy="4" rx="13" ry="8" fill="#47341d" opacity=".25"/>
        <circle r="12" fill="#fffbed" filter={paint("shadow")}/>
        <g transform="translate(-2 -5)" filter={paint("shadow")}>
          <circle r="11" fill={paint("ball")} stroke="#b7521c" strokeWidth=".6"/>
          <g stroke="#3c2414" strokeWidth="1.2" fill="none"><path d="M-10,-3Q0,1 10,3M-3,-10Q1,0 3,10M-8,-7Q4,-2 -1,11M6,-9Q-6,-1 8,7"/></g>
        </g>
      </g>;
    })()}
  </svg>;
}
