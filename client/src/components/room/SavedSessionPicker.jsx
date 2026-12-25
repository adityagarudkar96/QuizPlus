export function SavedSessionPicker({
  title = "Resume a saved session",
  description = "Select which player session you would like to continue in this tab.",
  sessions = [],
  onSelect,
  onRemove,
  busyPlayerId = "",
}) {
  if (!sessions.length) {
    return null;
  }

  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-sm font-semibold text-white">{title}</h2>
        <p className="mt-1 text-xs text-slate-400">{description}</p>
      </div>

      <ul className="space-y-2.5">
        {sessions.map((session) => {
          const isBusy = busyPlayerId === session.playerId;
          return (
            <li
              key={session.playerId}
              className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/90 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">{session.nickname}</p>
                <p className="mt-0.5 font-mono text-xs text-slate-400">
                  Room {session.roomCode}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  disabled={Boolean(busyPlayerId)}
                  onClick={() => onSelect(session)}
                  className="cursor-pointer rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isBusy ? "Joining..." : "Resume"}
                </button>
                {onRemove && (
                  <button
                    type="button"
                    disabled={Boolean(busyPlayerId)}
                    onClick={() => onRemove(session)}
                    className="cursor-pointer rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-600 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    Remove
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
