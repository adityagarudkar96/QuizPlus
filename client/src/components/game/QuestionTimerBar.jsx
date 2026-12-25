export function QuestionTimerBar({
  questionIndex,
  totalQuestions,
  remainingSeconds,
  progress,
  isReveal = false,
}) {
  const isLow = !isReveal && remainingSeconds <= 5;
  const isMid = !isReveal && !isLow && remainingSeconds <= 10;

  const pillClasses = isReveal
    ? "border-slate-700 bg-slate-800 text-slate-300"
    : isLow
      ? "border-rose-500/40 bg-rose-500/10 text-rose-300"
      : isMid
        ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
        : "border-indigo-500/30 bg-indigo-500/10 text-indigo-300";

  const barClasses = isReveal
    ? "bg-slate-600"
    : isLow
      ? "bg-rose-500"
      : isMid
        ? "bg-amber-400"
        : "bg-indigo-500";

  const widthPct = isReveal ? 0 : Math.max(0, Math.min(100, progress * 100));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="inline-flex items-center rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-indigo-300">
          Question {questionIndex + 1} of {totalQuestions}
        </span>

        <span
          className={`inline-flex items-center rounded-full border px-3 py-1 font-mono text-sm font-semibold tabular-nums ${pillClasses}`}
          aria-live="off"
        >
          {isReveal ? "Time up" : `${remainingSeconds}s`}
        </span>
      </div>

      <div className="h-2 overflow-hidden rounded-full bg-slate-800">
        <div
          className={`h-full rounded-full transition-[width] duration-200 ease-linear ${barClasses}`}
          style={{ width: `${widthPct}%` }}
        />
      </div>
    </div>
  );
}
