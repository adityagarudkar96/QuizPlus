import { Link } from "react-router-dom";

function formatUpdatedDate(isoString) {
  if (!isoString) {
    return "Just now";
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return "Recently";
  }
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function QuizCard({ quiz, hosting = false, onHostRoom, onDeleteRequest }) {
  const isDraft = quiz.questionCount === 0;
  const questionLabel = quiz.questionCount === 1 ? "1 question" : `${quiz.questionCount} questions`;

  return (
    <article className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900 p-6 transition hover:border-slate-700">
      <div>
        <div className="flex items-start justify-between gap-3">
          <h3 className="line-clamp-2 text-lg font-semibold text-white">{quiz.title}</h3>
          {isDraft ? (
            <span className="shrink-0 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-300">
              Draft
            </span>
          ) : (
            <span className="shrink-0 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-0.5 text-xs font-medium text-indigo-300">
              Ready
            </span>
          )}
        </div>

        <p className="mt-2 line-clamp-2 text-sm text-slate-400">
          {quiz.description || "No description provided."}
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
          <span>{questionLabel}</span>
          <span>Updated {formatUpdatedDate(quiz.updatedAt)}</span>
        </div>
      </div>

      <div className="mt-5 flex flex-col gap-2 border-t border-slate-800 pt-4">
        <button
          type="button"
          disabled={isDraft || hosting}
          title={isDraft ? "Add at least one question before hosting a room" : undefined}
          onClick={() => onHostRoom?.(quiz)}
          className="w-full cursor-pointer rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:ring-offset-2 focus:ring-offset-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isDraft ? "Add questions to host" : hosting ? "Creating room..." : "Host room"}
        </button>

        <div className="flex items-center gap-2">
          <Link
            to={`/quizzes/${quiz.id}/edit`}
            className="inline-flex flex-1 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-sm font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-700"
          >
            Edit
          </Link>
          <button
            type="button"
            onClick={() => onDeleteRequest(quiz)}
            className="cursor-pointer rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-sm font-medium text-rose-200 transition hover:border-rose-500/50 hover:bg-rose-500/20"
          >
            Delete
          </button>
        </div>
      </div>
    </article>
  );
}
