import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { DeleteQuizModal } from "../../components/quiz/DeleteQuizModal";
import { QuizCard } from "../../components/quiz/QuizCard";
import { useAuth } from "../../context/useAuth";
import { HostLayout } from "../../layouts/HostLayout";
import { getApiErrorMessage } from "../../services/api";
import { deleteQuiz, listQuizzes } from "../../services/quiz.service";
import { createRoomRequest, getSocketErrorMessage } from "../../services/room.service";

export function DashboardPage() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [quizzes, setQuizzes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [hostError, setHostError] = useState("");
  const [hostingQuizId, setHostingQuizId] = useState("");
  const [notice, setNotice] = useState(location.state?.notice || "");

  const [quizToDelete, setQuizToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  useEffect(() => {
    if (location.state?.notice) {
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.pathname, location.state, navigate]);

  useEffect(() => {
    let active = true;

    async function fetchQuizzes() {
      setLoading(true);
      setError("");
      try {
        const items = await listQuizzes();
        if (active) {
          setQuizzes(items);
        }
      } catch (err) {
        if (active) {
          setError(getApiErrorMessage(err, "Unable to load your quizzes."));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    fetchQuizzes();
    return () => {
      active = false;
    };
  }, []);

  async function handleRetry() {
    setLoading(true);
    setError("");
    try {
      const items = await listQuizzes();
      setQuizzes(items);
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to load your quizzes."));
    } finally {
      setLoading(false);
    }
  }

  function openDeleteModal(quiz) {
    setDeleteError("");
    setQuizToDelete(quiz);
  }

  function closeDeleteModal() {
    if (deleting) {
      return;
    }
    setDeleteError("");
    setQuizToDelete(null);
  }

  async function handleHostRoom(quiz) {
    if (!quiz || quiz.questionCount === 0 || hostingQuizId) {
      return;
    }
    setHostError("");
    setHostingQuizId(quiz.id);
    try {
      const room = await createRoomRequest(quiz.id);
      navigate(`/host/rooms/${room.roomCode}`);
    } catch (err) {
      setHostError(getSocketErrorMessage(err, "Unable to create a room for this quiz."));
    } finally {
      setHostingQuizId("");
    }
  }

  async function handleConfirmDelete() {
    if (!quizToDelete) {
      return;
    }
    setDeleting(true);
    setDeleteError("");
    try {
      await deleteQuiz(quizToDelete.id);
      const deletedTitle = quizToDelete.title;
      setQuizzes((prev) => prev.filter((item) => item.id !== quizToDelete.id));
      setQuizToDelete(null);
      setNotice(`Deleted "${deletedTitle}".`);
    } catch (err) {
      setDeleteError(getApiErrorMessage(err, "Unable to delete this quiz."));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <HostLayout subtitle="Host Dashboard">
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6 sm:p-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
              Host Workspace
            </p>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Welcome, {user?.name}
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-slate-400">
              Create and organize your multiple-choice quizzes. Draft quizzes can be saved with
              zero questions and completed later before launching a live room.
            </p>
          </div>

          <Link
            to="/quizzes/new"
            className="inline-flex shrink-0 items-center justify-center rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:ring-offset-2 focus:ring-offset-slate-900"
          >
            + Create quiz
          </Link>
        </div>
      </section>

      {notice && (
        <div
          role="status"
          className="mt-6 flex items-center justify-between gap-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice("")}
            className="cursor-pointer text-xs font-medium text-emerald-300 hover:text-emerald-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {hostError && (
        <div
          role="alert"
          className="mt-6 flex items-center justify-between gap-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
        >
          <span>{hostError}</span>
          <button
            type="button"
            onClick={() => setHostError("")}
            className="cursor-pointer text-xs font-medium text-rose-300 hover:text-rose-100"
          >
            Dismiss
          </button>
        </div>
      )}

      <section className="mt-8">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-lg font-semibold text-white">Your Quizzes</h2>
          {!loading && !error && (
            <span className="text-xs text-slate-400">
              {quizzes.length} {quizzes.length === 1 ? "quiz" : "quizzes"}
            </span>
          )}
        </div>

        {loading && (
          <div className="mt-4 flex items-center justify-center rounded-2xl border border-slate-800 bg-slate-900 px-6 py-12 text-sm text-slate-400">
            <span className="mr-3 h-4 w-4 animate-spin rounded-full border-2 border-indigo-400 border-t-transparent" />
            Loading your quizzes...
          </div>
        )}

        {!loading && error && (
          <div
            role="alert"
            className="mt-4 flex flex-col items-start justify-between gap-4 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-200 sm:flex-row sm:items-center"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={handleRetry}
              className="cursor-pointer rounded-lg border border-rose-400/40 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-100 transition hover:bg-rose-500/20"
            >
              Retry
            </button>
          </div>
        )}

        {!loading && !error && quizzes.length === 0 && (
          <div className="mt-4 rounded-2xl border border-dashed border-slate-800 bg-slate-900/50 px-6 py-12 text-center">
            <h3 className="text-base font-semibold text-white">No quizzes yet</h3>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-400">
              Start by creating your first quiz. You can save a draft immediately and add
              four-option questions whenever you are ready.
            </p>
            <Link
              to="/quizzes/new"
              className="mt-5 inline-flex items-center justify-center rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500"
            >
              Create your first quiz
            </Link>
          </div>
        )}

        {!loading && !error && quizzes.length > 0 && (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {quizzes.map((quiz) => (
              <QuizCard
                key={quiz.id}
                quiz={quiz}
                hosting={hostingQuizId === quiz.id}
                onHostRoom={handleHostRoom}
                onDeleteRequest={openDeleteModal}
              />
            ))}
          </div>
        )}
      </section>

      <section className="mt-8 flex flex-col gap-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="inline-flex rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
            History Ready
          </span>
          <h2 className="mt-3 text-lg font-semibold text-white">Game Results &amp; Player Join</h2>
          <p className="mt-1.5 text-sm text-slate-400">
            Completed game results are saved automatically to your history. Share the player join
            page or inspect past leaderboards anytime.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/results"
            className="inline-flex shrink-0 items-center justify-center rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-4 py-2.5 text-sm font-medium text-indigo-200 transition hover:bg-indigo-500/20"
          >
            View results history
          </Link>
          <Link
            to="/join"
            className="inline-flex shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-700"
          >
            Open player join page
          </Link>
        </div>
      </section>

      <DeleteQuizModal
        quiz={quizToDelete}
        deleting={deleting}
        error={deleteError}
        onCancel={closeDeleteModal}
        onConfirm={handleConfirmDelete}
      />
    </HostLayout>
  );
}
