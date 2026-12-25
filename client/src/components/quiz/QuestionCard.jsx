import { QUIZ_LIMITS } from "../../utils/quizValidation";

export function QuestionCard({ question, index, onChange, onRemove }) {
  const baseId = `question-${question.localKey}`;

  function updateField(field, value) {
    onChange(question.localKey, {
      ...question,
      [field]: value,
    });
  }

  function updateOption(optionIndex, value) {
    const nextOptions = [...question.options];
    nextOptions[optionIndex] = value;
    updateField("options", nextOptions);
  }

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600/20 text-xs font-semibold text-indigo-300">
            {index + 1}
          </span>
          <h3 className="text-base font-semibold text-white">Question {index + 1}</h3>
        </div>

        <button
          type="button"
          onClick={() => onRemove(question.localKey)}
          className="cursor-pointer rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-200 transition hover:border-rose-500/50 hover:bg-rose-500/20"
        >
          Remove
        </button>
      </div>

      <div className="mt-5 space-y-5">
        <div>
          <label
            htmlFor={`${baseId}-text`}
            className="mb-1.5 block text-sm font-medium text-slate-200"
          >
            Question text
          </label>
          <textarea
            id={`${baseId}-text`}
            rows={2}
            maxLength={QUIZ_LIMITS.MAX_QUESTION_TEXT_LENGTH}
            value={question.questionText}
            onChange={(event) => updateField("questionText", event.target.value)}
            placeholder="e.g., Which language runs in a browser?"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30"
          />
          <p className="mt-1 text-right text-xs text-slate-500">
            {question.questionText.length}/{QUIZ_LIMITS.MAX_QUESTION_TEXT_LENGTH}
          </p>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-slate-200">
              Answer options (select the correct one)
            </span>
            <span className="text-xs text-slate-500">4 unique options required</span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {question.options.map((option, optionIndex) => {
              const isCorrect = Number(question.correctOptionIndex) === optionIndex;
              const optionId = `${baseId}-option-${optionIndex}`;
              return (
                <div
                  key={optionId}
                  className={`flex items-center gap-2.5 rounded-lg border p-2 transition ${
                    isCorrect
                      ? "border-indigo-500/60 bg-indigo-500/10"
                      : "border-slate-700 bg-slate-950"
                  }`}
                >
                  <input
                    type="radio"
                    id={`${baseId}-correct-${optionIndex}`}
                    name={`${baseId}-correct`}
                    checked={isCorrect}
                    onChange={() => updateField("correctOptionIndex", optionIndex)}
                    aria-label={`Mark option ${optionIndex + 1} as correct for question ${index + 1}`}
                    className="h-4 w-4 shrink-0 cursor-pointer accent-indigo-500"
                  />
                  <label htmlFor={optionId} className="sr-only">
                    Question {index + 1} option {optionIndex + 1}
                  </label>
                  <input
                    id={optionId}
                    type="text"
                    maxLength={QUIZ_LIMITS.MAX_OPTION_TEXT_LENGTH}
                    value={option}
                    onChange={(event) => updateOption(optionIndex, event.target.value)}
                    placeholder={`Option ${optionIndex + 1}`}
                    className="w-full bg-transparent px-1 py-1 text-sm text-white placeholder-slate-500 outline-none"
                  />
                </div>
              );
            })}
          </div>
        </div>

        <div className="max-w-xs">
          <label
            htmlFor={`${baseId}-time`}
            className="mb-1.5 block text-sm font-medium text-slate-200"
          >
            Time limit (seconds)
          </label>
          <input
            id={`${baseId}-time`}
            type="number"
            min={QUIZ_LIMITS.MIN_TIME_LIMIT_SECONDS}
            max={QUIZ_LIMITS.MAX_TIME_LIMIT_SECONDS}
            step={1}
            value={question.timeLimit}
            onChange={(event) => updateField("timeLimit", event.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30"
          />
          <p className="mt-1 text-xs text-slate-500">
            Between {QUIZ_LIMITS.MIN_TIME_LIMIT_SECONDS} and {QUIZ_LIMITS.MAX_TIME_LIMIT_SECONDS}{" "}
            seconds (default {QUIZ_LIMITS.DEFAULT_TIME_LIMIT_SECONDS}s).
          </p>
        </div>
      </div>
    </section>
  );
}
