export function LeaderboardPanel({
  players = [],
  totalPlayers = 0,
  currentPlayerId = null,
  title = "Leaderboard",
}) {
  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-white">{title}</h2>
        <span className="rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-xs font-semibold text-indigo-300">
          {totalPlayers || players.length} {(totalPlayers || players.length) === 1 ? "player" : "players"}
        </span>
      </div>

      {players.length === 0 ? (
        <div className="mt-5 rounded-xl border border-dashed border-slate-800 bg-slate-950/60 px-6 py-8 text-center text-sm text-slate-400">
          No leaderboard entries yet.
        </div>
      ) : (
        <ul className="mt-5 space-y-2.5">
          {players.map((player) => {
            const isSelf = currentPlayerId && player.playerId === currentPlayerId;
            const rankBadgeClass =
              player.rank === 1
                ? "border-amber-500/50 bg-amber-500/15 text-amber-300"
                : player.rank === 2
                  ? "border-slate-500/50 bg-slate-700/60 text-slate-200"
                  : player.rank === 3
                    ? "border-amber-700/50 bg-amber-900/30 text-amber-200"
                    : "border-slate-800 bg-slate-900 text-slate-400";

            return (
              <li
                key={player.playerId}
                className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 ${
                  isSelf
                    ? "border-indigo-500/50 bg-indigo-500/10"
                    : "border-slate-800 bg-slate-950/80"
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border font-mono text-sm font-bold tabular-nums ${rankBadgeClass}`}
                  >
                    #{player.rank}
                  </span>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold text-white">
                        {player.nickname}
                      </span>
                      {isSelf && (
                        <span className="rounded-full border border-indigo-500/40 bg-indigo-500/20 px-2 py-0.5 text-[11px] font-medium text-indigo-200">
                          You
                        </span>
                      )}
                      {player.left && (
                        <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-400">
                          Left
                        </span>
                      )}
                      {!player.left && !player.connected && (
                        <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-400">
                          Offline
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <span className="shrink-0 font-mono text-sm font-bold text-white tabular-nums sm:text-base">
                  {player.score} <span className="text-xs font-normal text-slate-400">pts</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
