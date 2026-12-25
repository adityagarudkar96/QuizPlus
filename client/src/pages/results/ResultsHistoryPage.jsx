import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { HostLayout } from "../../layouts/HostLayout";
import { getApiErrorMessage } from "../../services/api";
import { listResults } from "../../services/result.service";

const PAGE_LIMIT = 20;

function formatDateTime(timestamp) {
  if (!timestamp) return "—";
  return new Date(timestamp).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function ResultsHistoryPage() {
  const [page, setPage] = useState(1);
  const [results, setResults] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: PAGE_LIMIT,
    total: 0,
    totalPages: 1,
    hasNextPage: false,
    hasPrevPage: false,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let active = true;

    async function fetchHistory() {
      setLoading(true);
      setError("");
      try {
        const data = await listResults({ page, limit: PAGE_LIMIT });
        if (!active) return;
        setResults(Array.isArray(data.results) ? data.results : []);
        setPagination(
          data.pagination || {
            page,
            limit: PAGE_LIMIT,
            total: 0,
            totalPages: 1,
            hasNextPage: false,
            hasPrevPage: false,
          }
        );
      } catch (err) {
        if (!active) return;
        setError(getApiErrorMessage(err, "Unable to load game results."));
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    fetchHistory();
    return () => {
      active = false;
    };
  }, [page, reloadToken]);

  return (
    <HostLayout subtitle="Game History">
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6 sm:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
              Completed Sessions
            </p>
            <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Game Results History
            </h1>
            <p className="mt-1.5 text-sm text-slate-400">
              Review final leaderboards and player performance for your completed games.
            </p>
          </div>
          <Link
            to="/dashboard"
            className="inline-flex shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-700"
          >
            &larr; Back to quizzes
          </Link>
        </div>
      </section>

      <section className="mt-6">
        {loading && (
          <div className="flex items-center justify-center rounded-2xl border border-slate-800 bg-slate-900 px-6 py-14 text-sm text-slate-400">
            <span className="mr-3 h-4 w-4 animate-spin rounded-full border-2 border-indigo-400 border-t-transparent" />
            Loading completed games...
          </div>
        )}

        {!loading && error && (
          <div
            role="alert"
            className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-200 sm:flex-row sm:items-center"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setReloadToken((v) => v + 1)}
              className="cursor-pointer rounded-lg border border-rose-400/40 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-100 transition hover:bg-rose-500/20"
            >
              Retry
            </button>
          </div>
        )}

        {!loading && !error && results.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/50 px-6 py-14 text-center">
            <h2 className="text-base font-semibold text-white">No completed games yet</h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-400">
              Finish a live quiz session from your dashboard and its final results will appear here
              automatically.
            </p>
            <Link
              to="/dashboard"
              className="mt-5 inline-flex items-center justify-center rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500"
            >
              Go to quizzes
            </Link>
          </div>
        )}

        {!loading && !error && results.length > 0 && (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <div className="mb-4 flex items-center justify-between text-xs text-slate-400">
              <span>
                Showing {results.length} of {pagination.total}{" "}
                {pagination.total === 1 ? "game" : "games"}
              </span>
              <span>
                Page {pagination.page} of {pagination.totalPages}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    <th className="pb-3 pr-4">Quiz</th>
                    <th className="pb-3 pr-4">Room</th>
                    <th className="pb-3 pr-4 text-right">Questions</th>
                    <th className="pb-3 pr-4 text-right">Players</th>
                    <th className="pb-3 pr-4">Completed</th>
                    <th className="pb-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {results.map((item) => (
                    <tr key={item.id} className="transition hover:bg-slate-800/40">
                      <td className="py-3.5 pr-4 font-medium text-white">
                        {item.quizTitle || "Untitled Quiz"}
                      </td>
                      <td className="py-3.5 pr-4">
                        <span className="rounded-md border border-slate-700 bg-slate-800 px-2 py-0.5 font-mono text-xs font-semibold tracking-wider text-slate-200">
                          {item.roomCode}
                        </span>
                      </td>
                      <td className="py-3.5 pr-4 text-right font-mono text-slate-300 tabular-nums">
                        {item.totalQuestions}
                      </td>
                      <td className="py-3.5 pr-4 text-right font-mono text-slate-300 tabular-nums">
                        {item.totalPlayers}
                      </td>
                      <td className="py-3.5 pr-4 text-slate-400">
                        {formatDateTime(item.completedAt)}
                      </td>
                      <td className="py-3.5 text-right">
                        <Link
                          to={`/results/${item.id}`}
                          className="inline-flex items-center rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-3 py-1.5 text-xs font-medium text-indigo-300 transition hover:bg-indigo-500/20"
                        >
                          View report
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {pagination.totalPages > 1 && (
              <div className="mt-5 flex items-center justify-end gap-2 border-t border-slate-800 pt-4">
                <button
                  type="button"
                  disabled={!pagination.hasPrevPage}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="cursor-pointer rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={!pagination.hasNextPage}
                  onClick={() => setPage((p) => p + 1)}
                  className="cursor-pointer rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </HostLayout>
  );
}
