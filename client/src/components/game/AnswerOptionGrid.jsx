const OPTION_LABELS = ["A", "B", "C", "D"];

export function AnswerOptionGrid({
  options = [],
  selectedOptionIndex = null,
  correctOptionIndex = null,
  interactive = false,
  disabled = false,
  submitting = false,
  onSelect,
}) {
  const isReveal = typeof correctOptionIndex === "number";

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {options.map((text, index) => {
        const isSelected = selectedOptionIndex === index;
        const isCorrect = isReveal && correctOptionIndex === index;
        const isWrongSelection = isReveal && isSelected && !isCorrect;

        let containerClasses =
          "border-slate-700 bg-slate-950/90 text-slate-100";
        let badgeClasses =
          "border-slate-700 bg-slate-800 text-slate-300";

        if (isReveal) {
          if (isCorrect) {
            containerClasses =
              "border-emerald-500/60 bg-emerald-500/10 text-emerald-100";
            badgeClasses =
              "border-emerald-500/50 bg-emerald-500/20 text-emerald-200";
          } else if (isWrongSelection) {
            containerClasses =
              "border-rose-500/60 bg-rose-500/10 text-rose-100";
            badgeClasses =
              "border-rose-500/50 bg-rose-500/20 text-rose-200";
          } else {
            containerClasses =
              "border-slate-800 bg-slate-950/50 text-slate-500";
            badgeClasses =
              "border-slate-800 bg-slate-900 text-slate-500";
          }
        } else if (isSelected) {
          containerClasses =
            "border-indigo-500/70 bg-indigo-500/15 text-white ring-1 ring-indigo-500/40";
          badgeClasses =
            "border-indigo-500/60 bg-indigo-600 text-white";
        } else if (interactive && !disabled) {
          containerClasses =
            "border-slate-700 bg-slate-950 text-slate-100 hover:border-indigo-500/60 hover:bg-slate-900";
        }

        const content = (
          <>
            <span
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-xs font-bold ${badgeClasses}`}
            >
              {OPTION_LABELS[index] || index + 1}
            </span>
            <span className="min-w-0 flex-1 break-words text-left text-sm font-medium sm:text-base">
              {text}
            </span>
            {isReveal && isCorrect && (
              <span className="shrink-0 rounded-full border border-emerald-500/40 bg-emerald-500/20 px-2 py-0.5 text-[11px] font-semibold text-emerald-200">
                Correct
              </span>
            )}
            {isReveal && isWrongSelection && (
              <span className="shrink-0 rounded-full border border-rose-500/40 bg-rose-500/20 px-2 py-0.5 text-[11px] font-semibold text-rose-200">
                Your pick
              </span>
            )}
            {!isReveal && isSelected && (
              <span className="shrink-0 rounded-full border border-indigo-500/40 bg-indigo-500/20 px-2 py-0.5 text-[11px] font-semibold text-indigo-200">
                {submitting ? "Sending..." : "Locked"}
              </span>
            )}
          </>
        );

        if (!interactive) {
          return (
            <div
              key={`${index}-${text}`}
              className={`flex items-center gap-3 rounded-xl border p-4 transition ${containerClasses}`}
            >
              {content}
            </div>
          );
        }

        return (
          <button
            key={`${index}-${text}`}
            type="button"
            disabled={disabled}
            onClick={() => onSelect?.(index)}
            className={`flex w-full cursor-pointer items-center gap-3 rounded-xl border p-4 text-left transition focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:ring-offset-2 focus:ring-offset-slate-900 disabled:cursor-not-allowed ${containerClasses}`}
          >
            {content}
          </button>
        );
      })}
    </div>
  );
}
