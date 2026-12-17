import { useId, useState } from "react";
import { usePreferences } from "../preferences/context";
import { aggregateShotZones, courtGeometry, insideThreePath, rimZonePath, shotZoneAt, zoneColor } from "../utils/shotZones.js";

export default function ZoneMap({ shots }) {
  const { t, language } = usePreferences();
  const id = `zones-${useId().replaceAll(":", "")}`;
  const [active, setActive] = useState(null);
  const zones = aggregateShotZones(shots);
  const { basket, paint } = courtGeometry;
  const url = name => `url(#${id}-${name})`;
  const description = zone => `${t(zone.label)}: ${zone.attempts ? `${Math.round(zone.makes / zone.attempts * 100)}%` : "—"}, ${zone.makes}/${zone.attempts} ${t("makes / attempts")}`;
  const percentage = zone => zone.attempts ? `${Math.round(zone.makes / zone.attempts * 100)}%` : "—";
  function highlightAtPointer(event) {
    const svg = event.currentTarget;
    const bounds = svg.getBoundingClientRect();
    const width = svg.clientWidth || bounds.width - 2 * svg.clientLeft;
    const height = svg.clientHeight || bounds.height - 2 * svg.clientTop;
    if (width <= 0 || height <= 0) return;
    const x = (event.clientX - bounds.left - svg.clientLeft) / width * 15;
    const y = (event.clientY - bounds.top - svg.clientTop) / height * 14;
    setActive(shotZoneAt(x, y));
  }
  return <div className="mx-auto w-full max-w-[480px]">
    <div dir="ltr" className="mb-2 grid grid-cols-2 gap-3">
      {zones.filter(zone => zone.narrow).map(zone => <button type="button" key={zone.id} dir={language === "he" ? "rtl" : "ltr"}
        className="rounded-lg border border-line bg-raised px-3 py-2 text-start text-ink"
        onFocus={() => setActive(zone.id)} onBlur={() => setActive(null)}
        onMouseEnter={() => setActive(zone.id)} onMouseLeave={() => setActive(null)} onClick={() => setActive(zone.id)}>
        <span className="flex items-center gap-2 text-xs font-semibold"><span className="h-3 w-3 shrink-0 rounded-sm border border-line" style={{ background: zoneColor(zone.makes, zone.attempts) }} />{t(zone.label)}</span>
        <span className="mt-1 flex items-baseline gap-2"><strong className="text-lg" dir="ltr">{percentage(zone)}</strong><span className="text-sm text-muted" dir="ltr">{zone.makes}/{zone.attempts}</span></span>
      </button>)}
    </div>
    <div dir="ltr" className="relative aspect-[15/14] w-full">
    <svg viewBox="0 0 15 14" preserveAspectRatio="none" className="zone-map absolute inset-0 h-full w-full border border-line bg-white" role="group" aria-label={t("Shot zones")}
      onPointerMove={highlightAtPointer} onPointerDown={highlightAtPointer} onPointerLeave={() => setActive(null)}>
      <defs>
        <clipPath id={`${id}-inside`}><path d={insideThreePath} /></clipPath>
        <clipPath id={`${id}-above`}><rect x="0" y="2.99" width="15" height="11.01" /></clipPath>
        <mask id={`${id}-mid`} maskUnits="userSpaceOnUse" x="0" y="0" width="15" height="14">
          <rect width="15" height="14" fill="white" /><rect {...paint} fill="black" />
        </mask>
        <mask id={`${id}-outside`} maskUnits="userSpaceOnUse" x="0" y="0" width="15" height="14">
          <rect width="15" height="14" fill="white" /><path d={insideThreePath} fill="black" />
        </mask>
        <mask id={`${id}-paint`} maskUnits="userSpaceOnUse" x="0" y="0" width="15" height="14">
          <rect width="15" height="14" fill="white" /><path d={rimZonePath} fill="black" />
        </mask>
      </defs>
      {zones.map(zone => {
        const fill = zoneColor(zone.makes, zone.attempts);
        const shape = zone.area === "rim"
          ? <path d={rimZonePath} fill={fill} />
          : zone.area === "paint" ? <rect {...paint} fill={fill} mask={url("paint")} />
          : <path d={zone.path} fill={fill} stroke="white" strokeWidth="0.045" />;
        return <g key={zone.id} data-zone={zone.id} tabIndex="0" role="img" aria-label={description(zone)} pointerEvents="none"
          onFocus={() => setActive(zone.id)} onBlur={() => setActive(null)}
          className={`zone-map-region ${active === zone.id ? "zone-map-region-active" : ""}`}>
          <title>{description(zone)}</title>
          <g clipPath={zone.area === "mid" ? url("inside") : zone.area === "three-above" ? url("above") : undefined}
            mask={zone.area === "mid" ? url("mid") : zone.area.startsWith("three") ? url("outside") : undefined}>
            {shape}
          </g>
        </g>;
      })}
      <g pointerEvents="none" fill="none" stroke="#334155" strokeWidth="0.08" strokeLinecap="round" strokeLinejoin="round">
        <path d="M0,0h15v14h-15z" />
        <path d="M0.9,0L0.9,2.99A6.75,6.75 0,0 0,14.1 2.99L14.1,0" /><rect {...paint} />
        <path d="M5.7 5.8 A1.8 1.8 0 0 0 9.3 5.8 M5.7 14 A1.8 1.8 0 0 1 9.3 14 M6.5 1.2 H8.5" />
        <circle cx={basket[0]} cy={basket[1]} r="0.225" />
        <path d="M6.25,1.575A1.25,1.25 0,0 0,8.75 1.575" />
      </g>
      {/* Masks only affect paint, not SVG hit testing. One surface handles all pointer input. */}
      <rect width="15" height="14" fill="transparent" pointerEvents="all" aria-hidden="true" />
    </svg>
    {zones.filter(zone => !zone.narrow).map(zone => <div key={zone.id} aria-hidden="true"
      className={`zone-stat-label ${active === zone.id ? "zone-stat-label-active" : ""}`}
      style={{ left: `${zone.anchor[0] / 15 * 100}%`, top: `${zone.anchor[1] / 14 * 100}%` }}>
      <strong dir="ltr">{percentage(zone)}</strong><span dir="ltr">{zone.makes}/{zone.attempts}</span>
    </div>)}
    </div>
    <div className="mt-3 text-center text-xs text-muted">
      <p>{t("FG% · makes / attempts")}</p>
      <div dir="ltr" className="mt-2 flex flex-wrap items-center justify-center gap-2" aria-label={t("Shooting percentage scale")}>
        <span>0%</span><span className="h-2 w-24 rounded-full" style={{ background: `linear-gradient(to right, ${zoneColor(0, 1)}, ${zoneColor(1, 1)})` }} /><span>100%</span>
        <span className="ms-2 inline-block h-2 w-2 rounded-full" style={{ background: zoneColor(0, 0) }} /><span>{t("No attempts")}</span>
      </div>
      <p className="mt-2 min-h-8" aria-live="polite">{active ? description(zones.find(zone => zone.id === active)) : t("Hover or focus a zone for details.")}</p>
    </div>
  </div>;
}
