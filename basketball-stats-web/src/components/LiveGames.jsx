import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router-dom';
import { apiClient } from '../api/apiClient';
import { usePreferences } from '../preferences/context';
import { liveClock } from '../utils/liveClock';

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
  // Advance from the server timestamp using local elapsed time, not browser wall-clock alignment.
  const now = Number(game.server_now || localNow) + Math.max(0, localNow - Number(game.received_at || localNow));
  const clock = liveClock(game, now);
  return <div className="mt-2 text-sm font-semibold">
    <span dir="ltr">{t(Number(game.current_period || 1) > Number(game.quarters_count || 4) ? `OT${game.current_period - Number(game.quarters_count || 4)}` : `Q${game.current_period || 1}`)} · {clock.text}</span>
    <span className="ms-2 text-muted">{t(clock.interrupted ? 'Live updates interrupted' : game.is_clock_running ? 'Running' : 'Paused')}</span>
  </div>;
}

export default function LiveGames() {
  const { data = [] } = useLiveGames();
  const { pathname } = useLocation();
  const { t, teamName } = usePreferences();
  if (!data.length) return null;
  const prominent = pathname === '/';
  return <aside className="mb-5 space-y-2" aria-label={t('Live games')}>
    {data.map(game => <Link key={game.id} to={`/games/${game.id}`} className={`block rounded-2xl border border-success bg-surface ${prominent ? 'p-5 text-xl' : 'px-4 py-3 text-sm'}`}>
      <span className="me-3 rounded-lg bg-success px-2 py-1 text-xs font-bold text-white">{t('LIVE')}</span>
      <span className="font-bold">{teamName('Afeka')} <span dir="ltr">{game.team_score} – {game.opponent_score}</span> {teamName(game.opponent_name)}</span>
      <LiveClock game={game} />
    </Link>)}
  </aside>;
}
