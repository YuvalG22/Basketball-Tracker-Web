import { usePreferences } from "../preferences/context";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { getGameDetails } from "../api/gamesApi";
import GameStatsView from "../components/GameDetails";
export default function GameDetailsPage() {
  const {
    t
  } = usePreferences();
  const {
    gameId
  } = useParams();
  const {
    data,
    isLoading,
    isError
  } = useQuery({
    queryKey: ["game-details", gameId],
    queryFn: () => getGameDetails(gameId),
    refetchInterval: query => query.state.data?.game?.status === "LIVE" ? 3000 : false,
    refetchOnMount: 'always', refetchOnWindowFocus: true, refetchOnReconnect: true, staleTime: 0
  });
  if (isLoading) return <p>{t("Loading...")}</p>;
  if (isError && !data) return <p>{t("Unable to load data. Please try again.")}{/* error details are not user-facing */}</p>;
  if (!["LIVE", "FINISHED"].includes(data?.game?.status)) return <p>{t("Completed game not found")}</p>;
  if (data.game.status !== "LIVE" && data.game.has_events === false) return <div className="space-y-4"><p>{t("No stats available")}</p><Link to="/games" className="text-accent underline">{t("Back to games")}</Link></div>;
  return <GameStatsView key={gameId} game={data.game} teamStats={data.teamStats} shots={data.shots ?? []} players={data.players ?? []} events={data.events ?? []} lineupEvents={data.lineupEvents ?? []} liveEvents={data.liveEvents} feedError={isError || data.liveFeedError} />;
}
