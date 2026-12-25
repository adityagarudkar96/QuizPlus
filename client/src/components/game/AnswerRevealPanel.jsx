export function AnswerRevealPanel({ reveal, myAnswer = null }) {
  if (!reveal) {
    return null;
  }

  const stats = reveal.answerStats || { correct: 0, incorrect: 0, unanswered: 0 };
  const hasPersonal = myAnswer && typeof myAnswer.isCorrect === "boolean";
  const didAnswer =
    hasPersonal &&
    typeof myAnswer.selectedOptionIndex === "number" &&
    myAnswer.selectedOptionIndex >= 0;

  return (
    <div className="space-y-4">
      {hasPersonal && (
        <div
          role="status"
          className={`rounded-xl border px-5 py-4 ${
            myAnswer.isCorrect
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-100"
              : didAnswer
                ? "border-rose-500/40 bg-rose-500/10 text-rose-100"
                : "border-amber-500/40 bg-amber-500/10 text-amber-100"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-base font-bold text-white">
                {myAnswer.isCorrect
                  ? "Correct!"
                  : didAnswer
                    ? "Incorrect"
                    : "Time expired — no answer submitted"}
              </p>
              <p className="mt-0.5 text-sm opacity-90">
                Correct answer: <span className="font-semibold">{reveal.correctAnswer}</span>
              </p>
            </div>
            <div className="text-right">
              <p className="font-mono text-lg font-bold text-white tabular-nums">
                +{myAnswer.pointsEarned || 0} pts
              </p>
              <p className="text-xs opacity-80">Total: {myAnswer.totalScore ?? 0} pts</p>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-center">
          <p className="font-mono text-2xl font-bold text-emerald-300 tabular-nums">
            {stats.correct ?? 0}
          </p>
          <p className="mt-0.5 text-xs font-medium text-emerald-200/80">Correct</p>
        </div>

        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-center">
          <p className="font-mono text-2xl font-bold text-rose-300 tabular-nums">
            {stats.incorrect ?? 0}
          </p>
          <p className="mt-0.5 text-xs font-medium text-rose-200/80">Incorrect</p>
        </div>

        <div className="rounded-xl border border-slate-700 bg-slate-800/70 px-4 py-3 text-center">
          <p className="font-mono text-2xl font-bold text-slate-200 tabular-nums">
            {stats.unanswered ?? 0}
          </p>
          <p className="mt-0.5 text-xs font-medium text-slate-400">Unanswered</p>
        </div>
      </div>
    </div>
  );
}
