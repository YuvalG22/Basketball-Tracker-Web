import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router-dom';
import { apiClient } from '../api/apiClient';
import { usePreferences } from '../preferences/context';
import { liveClock } from '../utils/liveClock';
import LiveIndicator from './LiveIndicator';

function useLiveGames() {
  return useQuery({ queryKey: ['live-games'], queryFn: async () => {
    const response = await apiClient.get('/games/live');
    return response.data.map(game => ({...game, received_at: Date.now()}));
  }, refetchInterval: 3000, staleTime: 2000, refetchOnMount: 'always', refetchOnWindowFocus: 'always',
  refetchOnReconnect: 'always', retry: 1 });
}

export function LiveClock({ game }) {
  const { t } = usePreferences();
  const [localNow, tick] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => tick(Date.now()), 1000); return () => clearInterval(id); }, []);
  // This timer checks feed health only; game time changes with confirmed snapshots.
  const now = Number(game.server_now || localNow) + Math.max(0, localNow - Number(game.received_at || localNow));
  const clock = liveClock(game, now);
  return <div className="live-clock mt-2 flex flex-col items-center gap-1 font-semibold">
    <span dir="ltr" className="flex items-center gap-2">
      <span className="text-sm text-muted">{t(Number(game.current_period || 1) > Number(game.quarters_count || 4) ? `OT${game.current_period - Number(game.quarters_count || 4)}` : `Q${game.current_period || 1}`)}</span>
      <span className="live-clock-time text-3xl font-black tabular-nums sm:text-4xl">{clock.text}</span>
    </span>
    <span className="text-xs text-muted">{t(clock.interrupted ? 'Live updates interrupted' : game.is_clock_running ? 'Running' : 'Paused')}</span>
  </div>;
}

export default function LiveGames() {
  const { data = [] } = useLiveGames();
  const { pathname } = useLocation();
  const { t, teamName } = usePreferences();
  if (!data.length) return null;
  const prominent = pathname === '/';
  return <aside className="mb-5 space-y-2" aria-label={t('Live games')}>
    {data.map(game => <Link key={game.id} to={`/games/${game.id}`} className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-danger bg-surface ${prominent ? 'p-5 text-xl' : 'px-4 py-3 text-sm'}`}>
      <span className="flex min-w-0 flex-wrap items-center gap-3">
        <span className="rounded-lg bg-raised px-2 py-1 text-xs font-bold"><LiveIndicator label={t('LIVE')} showLabel /></span>
        <span className="font-bold">{teamName('Afeka')} <span dir="ltr">{game.team_score} – {game.opponent_score}</span> {teamName(game.opponent_name)}</span>
      </span>
      <LiveClock game={game} />
    </Link>)}
  </aside>;
}
