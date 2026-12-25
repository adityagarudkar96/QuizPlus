export function AnswerProgressBar({ answeredCount = 0, eligiblePlayers = 0 }) {
  const safeTotal = Math.max(0, eligiblePlayers);
  const safeAnswered = Math.max(0, Math.min(answeredCount, safeTotal));
  const percent = safeTotal > 0 ? Math.round((safeAnswered / safeTotal) * 100) : 0;

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-medium text-slate-300">Answer progress</span>
        <span className="font-mono font-semibold text-white tabular-nums">
          {safeAnswered} / {safeTotal}{" "}
          <span className="font-sans text-xs font-normal text-slate-400">
            eligible {safeTotal === 1 ? "player" : "players"}
          </span>
        </span>
      </div>

      <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-slate-800">
        <div
          className="h-full rounded-full bg-indigo-500 transition-[width] duration-300"
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}
