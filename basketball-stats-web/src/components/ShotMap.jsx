import { useState, useSyncExternalStore } from "react";
import { usePreferences } from "../preferences/context";
import { gameShots } from "../utils/gameShots.js";
import ZoneMap from "./ZoneMap";

const wideMapQuery = "(min-width: 1280px)";
function subscribeToMapWidth(callback) {
  const query = window.matchMedia?.(wideMapQuery);
  query?.addEventListener?.("change", callback);
  return () => query?.removeEventListener?.("change", callback);
}
const isWideMap = () => window.matchMedia?.(wideMapQuery).matches ?? false;

export default function ShotMap({ shots = [], allowZones = false, highlightedShot = null }) {
  const { t } = usePreferences();
  const [filter, setFilter] = useState("all");
  const [view, setView] = useState("shots");
  const wide = useSyncExternalStore(subscribeToMapWidth, isWideMap, () => false);
  const sideBySide = allowZones && wide;
  const validShots = gameShots(shots);
  const showZones = allowZones && (sideBySide || view === "zones");
  return <>
    {allowZones && !sideBySide && <div className="mb-3 flex justify-center gap-2" role="group" aria-label={t("Shot map view")}>
      <FilterButton label="Shots" active={view === "shots"} onClick={() => setView("shots")} />
      <FilterButton label="Zones" active={view === "zones"} onClick={() => setView("zones")} />
    </div>}
    <div className={sideBySide ? "grid min-w-0 grid-cols-2 items-start gap-6" : undefined}>
    {(!showZones || sideBySide) && <div className="min-w-0">
      {sideBySide && <h3 className="mb-3 text-center text-base font-bold">{t("Shots")}</h3>}
      <ShotChart shots={validShots} filter={filter} expanded={sideBySide} highlightedShot={validShots.includes(highlightedShot) ? highlightedShot : null} />
    <div className="mt-3 flex flex-wrap justify-center gap-2" role="group" aria-label={t("Filter shots")}>
      <FilterButton label={t("All shots")} active={filter === "all"} onClick={() => setFilter("all")} />
      <FilterButton label={t("Makes")} active={filter === "makes"} onClick={() => setFilter("makes")} />
      <FilterButton label={t("Misses")} active={filter === "misses"} onClick={() => setFilter("misses")} />
    </div>
    </div>}
    {showZones && <div className="min-w-0">
      {sideBySide && <h3 className="mb-3 text-center text-base font-bold">{t("Zones")}</h3>}
      <ZoneMap shots={validShots} />
    </div>}
    </div>
    {validShots.length === 0 && <p className="mt-3 text-center text-sm text-muted">{t("No shot locations recorded.")}</p>}
  </>;
}

function ShotChart({
  shots,
  filter,
  highlightedShot,
  expanded = false
}) {
  const {
    t
  } = usePreferences();
  const filteredShots = shots.filter(shot => {
    if (shot === highlightedShot) return true;
    const isMade = shot.type === "TWO_MADE" || shot.type === "THREE_MADE";
    if (filter === "makes") {
      return isMade;
    }
    if (filter === "misses") {
      return !isMade;
    }
    return true;
  });
  return <div dir="ltr" className={`relative mx-auto bg-white aspect-[15/14] w-full overflow-hidden border border-line ${expanded ? "max-w-[480px]" : "max-w-[320px]"}`}>
      <img src="/court_full.svg" alt={t("Basketball court")} className="absolute inset-0 h-full w-full object-fill" />

      {filteredShots.map((shot, index) => {
      const x = Number(shot.shot_x);
      const y = Number(shot.shot_y);
      const isMade = shot.type === "TWO_MADE" || shot.type === "THREE_MADE";
      const highlighted = shot === highlightedShot;
      return <div key={shot.id ?? index} data-shot-id={shot.id} data-highlighted={highlighted || undefined} className={`absolute -translate-x-1/2 -translate-y-1/2 ${highlighted ? "z-10 rounded-full bg-white p-0.5 ring-2 ring-accent shadow-lg" : ""}`} style={{
        left: `${x / 15 * 100}%`,
        top: `${y / 14 * 100}%`,
        opacity: highlightedShot && !highlighted ? 0.35 : 1,
        scale: highlighted ? "1.1" : undefined
      }}>

            {isMade ? <div className="h-3 w-3 rounded-full border-[3px] border-success" /> : <div className="relative h-3 w-3">
                <div className="absolute left-1/2 top-1/2 h-3 w-[3px] -translate-x-1/2 -translate-y-1/2 rotate-45 bg-danger" />
                <div className="absolute left-1/2 top-1/2 h-3 w-[3px] -translate-x-1/2 -translate-y-1/2 -rotate-45 bg-danger" />
              </div>}
          </div>;
    })}
    </div>;
}
function FilterButton({
  label,
  active,
  onClick
}) {
  const {
    t
  } = usePreferences();
  return <button type="button" aria-pressed={active} onClick={onClick} className={`rounded-full px-3 py-1 text-xs font-semibold transition ${active ? "bg-accent text-white" : "bg-surface text-muted"}`}>

      {t(label)}
    </button>;
}
