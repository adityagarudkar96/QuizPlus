export function PlayerListPanel({
  players = [],
  playerCount = 0,
  maxPlayers = 100,
  currentPlayerId = "",
}) {
  const safeMax = maxPlayers > 0 ? maxPlayers : 100;
  const capacityPct = Math.min(100, Math.round((playerCount / safeMax) * 100));

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-white">Players in lobby</h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Up to {safeMax} players can join this room.
          </p>
        </div>

        <span className="inline-flex w-fit items-center rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-sm font-semibold text-indigo-300">
          {playerCount} / {safeMax}
        </span>
      </div>

      <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-slate-800" aria-hidden="true">
        <div
          className="h-full rounded-full bg-indigo-500 transition-all duration-300"
          style={{ width: `${capacityPct}%` }}
        />
      </div>

      {players.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-slate-800 bg-slate-950/60 px-6 py-10 text-center">
          <p className="text-sm font-medium text-slate-300">Waiting for players to join...</p>
          <p className="mt-1 text-xs text-slate-500">
            Share the room code or join link above so participants can enter the lobby.
          </p>
        </div>
      ) : (
        <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {players.map((player) => {
            const isSelf = currentPlayerId && player.playerId === currentPlayerId;
            return (
              <li
                key={player.playerId}
                className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 ${
                  isSelf
                    ? "border-indigo-500/50 bg-indigo-500/10"
                    : "border-slate-800 bg-slate-950/80"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                      player.connected ? "bg-emerald-400" : "bg-slate-500"
                    }`}
                    title={player.connected ? "Connected" : "Reconnecting / Offline"}
                    aria-hidden="true"
                  />
                  <span className="truncate text-sm font-medium text-white">
                    {player.nickname}
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {isSelf && (
                    <span className="rounded-full border border-indigo-500/40 bg-indigo-500/20 px-2 py-0.5 text-[11px] font-medium text-indigo-200">
                      You
                    </span>
                  )}
                  <span
                    className={`text-xs ${
                      player.connected ? "text-emerald-300" : "text-slate-500"
                    }`}
                  >
                    {player.connected ? "Online" : "Offline"}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
