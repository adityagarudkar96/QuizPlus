import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { FinalResultsPanel } from "../../components/game/FinalResultsPanel";
import { HostLayout } from "../../layouts/HostLayout";
import { getApiErrorMessage } from "../../services/api";
import { getResultById } from "../../services/result.service";

function formatDateTime(timestamp) {
  if (!timestamp) return "—";
  return new Date(timestamp).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function ResultDetailPage() {
  const { resultId } = useParams();
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function fetchResult() {
      setLoading(true);
      setError("");
      try {
        const doc = await getResultById(resultId);
        if (active) {
          setResult(doc);
        }
      } catch (err) {
        if (active) {
          setError(getApiErrorMessage(err, "Unable to load this game result."));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    fetchResult();
    return () => {
      active = false;
    };
  }, [resultId]);

  return (
    <HostLayout subtitle="Game Report">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/results"
            className="text-sm font-medium text-indigo-400 transition hover:text-indigo-300"
          >
            &larr; Back to results
          </Link>
          {result?.roomCode && (
            <>
              <span className="text-slate-700" aria-hidden="true">
                |
              </span>
              <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 font-mono text-xs font-semibold tracking-wider text-slate-200">
                {result.roomCode}
              </span>
            </>
          )}
        </div>
        {result?.completedAt && (
          <p className="text-xs text-slate-400">
            Completed {formatDateTime(result.completedAt)}
          </p>
        )}
      </div>

      {loading && (
        <div className="flex items-center justify-center rounded-2xl border border-slate-800 bg-slate-900 px-6 py-16 text-sm text-slate-400">
          <span className="mr-3 h-4 w-4 animate-spin rounded-full border-2 border-indigo-400 border-t-transparent" />
          Loading game report...
        </div>
      )}

      {!loading && error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-200"
        >
          <p className="font-semibold text-white">Could not load result</p>
          <p className="mt-1">{error}</p>
          <Link
            to="/results"
            className="mt-5 inline-flex rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-500"
          >
            Return to results history
          </Link>
        </div>
      )}

      {!loading && !error && result && (
        <FinalResultsPanel
          results={{
            ...result,
            persisted: true,
            resultId: result.id,
            leaderboard: result.players || [],
          }}
          isHost
          showPersistenceStatus={false}
          actionLabel="All results"
          actionTo="/results"
        />
      )}
    </HostLayout>
  );
}
