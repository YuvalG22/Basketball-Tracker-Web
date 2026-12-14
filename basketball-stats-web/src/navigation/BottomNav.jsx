import { usePreferences } from "../preferences/context";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { NavLink, useLocation, useMatch } from "react-router-dom";

const narrowQuery = "(max-width: 639px)";
function subscribeToWidth(callback) {
  const query = window.matchMedia?.(narrowQuery);
  query?.addEventListener("change", callback);
  return () => query?.removeEventListener("change", callback);
}
const isNarrow = () => window.matchMedia?.(narrowQuery).matches ?? false;
const items = [{
  to: "/",
  label: "Home",
  icon: "home"
}, {
  to: "/season",
  label: "Season",
  icon: "stats"
}, {
  to: "/games",
  label: "Games",
  icon: "games"
}, {
  to: "/players",
  label: "Players",
  icon: "players"
}, {
  to: "/league",
  label: "League",
  icon: "league"
}];
export default function BottomNav() {
  const location = useLocation();
  const gamePage = useMatch("/games/:gameId");
  const narrow = useSyncExternalStore(subscribeToWidth, isNarrow, () => false);
  const hideOnScroll = Boolean(gamePage && narrow);
  return <NavigationBar key={`${location.key}-${hideOnScroll}`} hideOnScroll={hideOnScroll} />;
}

function NavigationBar({ hideOnScroll }) {
  const [hidden, setHidden] = useState(false);
  const navRef = useRef(null);
  useEffect(() => {
    if (!hideOnScroll) return;
    // Clamp overscroll so bouncing at either end cannot reverse the direction.
    const scrollPosition = () => Math.max(0, Math.min(window.scrollY,
      Math.max(0, document.documentElement.scrollHeight - window.innerHeight)));
    let previous = scrollPosition();
    let movement = 0;
    const onScroll = () => {
      const current = scrollPosition();
      const delta = current - previous;
      previous = current;
      if (current <= 16 || navRef.current?.contains(document.activeElement)) {
        movement = 0;
        setHidden(false);
        return;
      }
      if (!delta) return;
      movement = Math.sign(delta) === Math.sign(movement) ? movement + delta : delta;
      if (Math.abs(movement) >= 8) {
        setHidden(movement > 0);
        movement = 0;
      }
    };
    const onKeyDown = event => {
      if (event.key === "Tab") setHidden(false);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [hideOnScroll]);
  const {
    t
  } = usePreferences();
  return <nav ref={navRef} aria-hidden={hidden || undefined} onFocusCapture={() => setHidden(false)} className={`fixed bottom-0 left-0 right-0 z-50 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl transition-transform duration-200 motion-reduce:transition-none ${hidden ? "translate-y-full pointer-events-none" : "translate-y-0"}`}>
      <div className="mx-auto grid max-w-5xl grid-cols-5 px-2 py-2">
        {items.map(item => <NavLink key={item.to} to={item.to} tabIndex={hidden ? -1 : undefined} className={({
        isActive
      }) => `flex flex-col items-center justify-center gap-1 rounded-2xl py-2 transition-all ${isActive ? "text-accent" : "text-muted"}`}>

            <span className="text-lg">
              <NavIcon name={item.icon} />
            </span>

            <span className="text-[11px] font-semibold">
              {t(item.label)}
            </span>
          </NavLink>)}
      </div>
    </nav>;
}
function NavIcon({
  name
}) {
  const paths = {
    home: "M3 10.5 12 3l9 7.5M5 9v12h5v-7h4v7h5V9",
    stats: "M4 20V10h4v10M10 20V4h4v16M16 20v-7h4v7",
    games: "M8 2v4m8-4v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z",
    players: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a8 8 0 0 1 16 0v2",
    league: "M8 3h8v5a4 4 0 0 1-8 0V3ZM8 5H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4m-4 1v5m-4 4h8m-6-4h4v4"
  };
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>;
}
