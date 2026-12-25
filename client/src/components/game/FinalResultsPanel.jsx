import { Link } from "react-router-dom";

export function FinalResultsPanel({
  results,
  currentPlayerId = null,
  isHost = false,
  showPersistenceStatus = true,
  actionLabel = "Back to dashboard",
  actionTo = "/dashboard",
  onActionClick = null,
}) {
  if (!results) {
    return null;
  }

  const leaderboard = results.leaderboard || [];
  const topThree = leaderboard.slice(0, 3);
  const myEntry = currentPlayerId
    ? leaderboard.find((p) => p.playerId === currentPlayerId) || null
    : null;
  const hasPersistenceFlag = typeof results.persisted === "boolean";
  const isPersisted = Boolean(results.persisted);
  const savedResultId = results.resultId || null;

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6 sm:p-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
                Game Completed
              </p>
              {showPersistenceStatus && hasPersistenceFlag && (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                    isPersisted
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                      : "border-amber-500/30 bg-amber-500/10 text-amber-300"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isPersisted ? "bg-emerald-400" : "animate-pulse bg-amber-400"
                    }`}
                  />
                  {isPersisted ? "Saved to history" : "Saving result…"}
                </span>
              )}
            </div>
            <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {results.quizTitle || "Final Results"}
            </h1>
            <p className="mt-1.5 text-sm text-slate-400">
              {results.totalQuestions}{" "}
              {results.totalQuestions === 1 ? "question" : "questions"} &middot;{" "}
              {results.totalPlayers}{" "}
              {results.totalPlayers === 1 ? "participant" : "participants"}
            </p>
            {showPersistenceStatus && hasPersistenceFlag && !isPersisted && (
              <p className="mt-2 text-xs text-amber-200/90">
                Results are temporarily retained while background saving finishes. You can safely
                refresh this page.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {isHost && isPersisted && savedResultId && (
              <Link
                to={`/results/${savedResultId}`}
                className="inline-flex items-center justify-center rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-4 py-2.5 text-sm font-medium text-indigo-200 transition hover:bg-indigo-500/20"
              >
                View saved report
              </Link>
            )}
            {onActionClick ? (
              <button
                type="button"
                onClick={onActionClick}
                className="cursor-pointer rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:ring-offset-2 focus:ring-offset-slate-900"
              >
                {actionLabel}
              </button>
            ) : (
              <Link
                to={actionTo}
                className="inline-flex items-center justify-center rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:ring-offset-2 focus:ring-offset-slate-900"
              >
                {actionLabel}
              </Link>
            )}
          </div>
        </div>

        {myEntry && (
          <div className="mt-6 rounded-xl border border-indigo-500/40 bg-indigo-500/10 p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
                  Your Final Result
                </p>
                <p className="mt-1 text-xl font-bold text-white">
                  Rank #{myEntry.rank} &middot; {myEntry.score} pts
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-sm">
                <span className="text-emerald-300">
                  {myEntry.correctAnswers ?? 0} correct
                </span>
                <span className="text-rose-300">
                  {myEntry.wrongAnswers ?? 0} wrong
                </span>
                <span className="text-slate-300">
                  {myEntry.unanswered ?? 0} unanswered
                </span>
              </div>
            </div>
          </div>
        )}
      </section>

      {topThree.length > 0 && (
        <section className="grid gap-4 sm:grid-cols-3">
          {topThree.map((player) => {
            const accentClass =
              player.rank === 1
                ? "border-amber-500/40 bg-amber-500/10"
                : player.rank === 2
                  ? "border-slate-600 bg-slate-800/70"
                  : "border-amber-700/40 bg-amber-900/20";

            return (
              <div
                key={player.playerId}
                className={`rounded-2xl border p-5 text-center ${accentClass}`}
              >
                <p className="font-mono text-xs font-bold uppercase tracking-wider text-slate-300">
                  Rank #{player.rank}
                </p>
                <p className="mt-2 truncate text-lg font-bold text-white">
                  {player.nickname}
                </p>
                <p className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
                  {player.score}{" "}
                  <span className="text-xs font-normal text-slate-400">pts</span>
                </p>
                {player.left && (
                  <span className="mt-2 inline-block rounded-full border border-slate-700 bg-slate-900/80 px-2 py-0.5 text-[11px] font-medium text-slate-400">
                    Left early
                  </span>
                )}
              </div>
            );
          })}
        </section>
      )}

      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-lg font-semibold text-white">Final Standings</h2>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <th className="pb-3 pr-4">Rank</th>
                <th className="pb-3 pr-4">Player</th>
                <th className="pb-3 pr-4 text-right">Correct</th>
                <th className="pb-3 pr-4 text-right">Wrong</th>
                <th className="pb-3 pr-4 text-right">Unanswered</th>
                <th className="pb-3 text-right">Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {leaderboard.map((player) => {
                const isSelf = currentPlayerId && player.playerId === currentPlayerId;
                return (
                  <tr
                    key={player.playerId}
                    className={isSelf ? "bg-indigo-500/10" : ""}
                  >
                    <td className="py-3 pr-4 font-mono font-bold text-slate-200 tabular-nums">
                      #{player.rank}
                    </td>
                    <td className="py-3 pr-4 font-medium text-white">
                      <span className="inline-flex items-center gap-2">
                        <span>{player.nickname}</span>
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
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-right font-mono text-emerald-300 tabular-nums">
                      {player.correctAnswers ?? 0}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono text-rose-300 tabular-nums">
                      {player.wrongAnswers ?? 0}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono text-slate-400 tabular-nums">
                      {player.unanswered ?? 0}
                    </td>
                    <td className="py-3 text-right font-mono font-bold text-white tabular-nums">
                      {player.score}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
