import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { QuestionCard } from "../../components/quiz/QuestionCard";
import { HostLayout } from "../../layouts/HostLayout";
import { getApiErrorMessage } from "../../services/api";
import { createQuiz, getQuizById, updateQuiz } from "../../services/quiz.service";
import {
  QUIZ_LIMITS,
  createEmptyQuestion,
  validateQuizForm,
} from "../../utils/quizValidation";

export function QuizEditorPage() {
  const { quizId } = useParams();
  return <QuizEditorForm key={quizId || "new"} quizId={quizId} />;
}

function QuizEditorForm({ quizId }) {
  const isEditMode = Boolean(quizId);
  const navigate = useNavigate();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [questions, setQuestions] = useState([]);

  const [loadingQuiz, setLoadingQuiz] = useState(isEditMode);
  const [loadError, setLoadError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isEditMode) {
      return undefined;
    }

    let active = true;

    async function loadQuiz() {
      try {
        const quiz = await getQuizById(quizId);
        if (!active) {
          return;
        }
        setTitle(quiz.title || "");
        setDescription(quiz.description || "");
        setQuestions(
          Array.isArray(quiz.questions)
            ? quiz.questions.map((question) => ({
                localKey: question.id || crypto.randomUUID(),
                questionText: question.questionText || "",
                options: Array.isArray(question.options)
                  ? [...question.options]
                  : ["", "", "", ""],
                correctOptionIndex: question.correctOptionIndex ?? 0,
                timeLimit: question.timeLimit ?? QUIZ_LIMITS.DEFAULT_TIME_LIMIT_SECONDS,
              }))
            : []
        );
      } catch (err) {
        if (active) {
          setLoadError(getApiErrorMessage(err, "Unable to load this quiz."));
        }
      } finally {
        if (active) {
          setLoadingQuiz(false);
        }
      }
    }

    loadQuiz();
    return () => {
      active = false;
    };
  }, [isEditMode, quizId]);

  function handleAddQuestion() {
    setSubmitError("");
    setQuestions((prev) => [...prev, createEmptyQuestion()]);
  }

  function handleQuestionChange(localKey, updatedQuestion) {
    setQuestions((prev) =>
      prev.map((question) => (question.localKey === localKey ? updatedQuestion : question))
    );
  }

  function handleRemoveQuestion(localKey) {
    setQuestions((prev) => prev.filter((question) => question.localKey !== localKey));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitError("");

    const validationResult = validateQuizForm({ title, description, questions });
    if (typeof validationResult === "string") {
      setSubmitError(validationResult);
      return;
    }

    setSaving(true);
    try {
      if (isEditMode) {
        await updateQuiz(quizId, validationResult.payload);
        navigate("/dashboard", {
          replace: true,
          state: { notice: `Saved changes to "${validationResult.payload.title}".` },
        });
      } else {
        await createQuiz(validationResult.payload);
        navigate("/dashboard", {
          replace: true,
          state: { notice: `Created "${validationResult.payload.title}".` },
        });
      }
    } catch (err) {
      setSubmitError(getApiErrorMessage(err, "Unable to save this quiz."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <HostLayout subtitle={isEditMode ? "Edit Quiz" : "Create Quiz"}>
      <div className="mb-6">
        <Link
          to="/dashboard"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-400 transition hover:text-indigo-300"
        >
          ← Back to dashboard
        </Link>
      </div>

      {loadingQuiz && (
        <div className="flex items-center justify-center rounded-2xl border border-slate-800 bg-slate-900 px-6 py-16 text-sm text-slate-400">
          <span className="mr-3 h-4 w-4 animate-spin rounded-full border-2 border-indigo-400 border-t-transparent" />
          Loading quiz...
        </div>
      )}

      {!loadingQuiz && loadError && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6">
          <h1 className="text-lg font-semibold text-white">Unable to open quiz</h1>
          <p role="alert" className="mt-2 text-sm text-rose-200">
            {loadError}
          </p>
          <Link
            to="/dashboard"
            className="mt-4 inline-flex items-center justify-center rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-700"
          >
            Return to dashboard
          </Link>
        </div>
      )}

      {!loadingQuiz && !loadError && (
        <form onSubmit={handleSubmit} className="space-y-6" noValidate>
          <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
                  {isEditMode ? "Quiz Editor" : "New Quiz"}
                </p>
                <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-white">
                  {isEditMode ? "Edit quiz" : "Create a quiz"}
                </h1>
              </div>

              {questions.length === 0 && (
                <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-300">
                  Draft (0 questions)
                </span>
              )}
            </div>

            {submitError && (
              <div
                role="alert"
                className="mt-5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
              >
                {submitError}
              </div>
            )}

            <div className="mt-6 space-y-5">
              <div>
                <label htmlFor="quiz-title" className="mb-1.5 block text-sm font-medium text-slate-200">
                  Title
                </label>
                <input
                  id="quiz-title"
                  type="text"
                  maxLength={QUIZ_LIMITS.MAX_TITLE_LENGTH}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="e.g., JavaScript Basics"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30"
                />
                <p className="mt-1 text-right text-xs text-slate-500">
                  {title.length}/{QUIZ_LIMITS.MAX_TITLE_LENGTH}
                </p>
              </div>

              <div>
                <label
                  htmlFor="quiz-description"
                  className="mb-1.5 block text-sm font-medium text-slate-200"
                >
                  Description <span className="font-normal text-slate-500">(optional)</span>
                </label>
                <textarea
                  id="quiz-description"
                  rows={3}
                  maxLength={QUIZ_LIMITS.MAX_DESCRIPTION_LENGTH}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="Briefly describe what this quiz covers."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30"
                />
                <p className="mt-1 text-right text-xs text-slate-500">
                  {description.length}/{QUIZ_LIMITS.MAX_DESCRIPTION_LENGTH}
                </p>
              </div>
            </div>
          </section>

          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-white">
                  Questions ({questions.length})
                </h2>
                <p className="text-xs text-slate-400">
                  You can save a draft with 0 questions. At least 1 valid question is required to
                  host a live room.
                </p>
              </div>

              <button
                type="button"
                onClick={handleAddQuestion}
                className="cursor-pointer rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-4 py-2 text-sm font-medium text-indigo-300 transition hover:border-indigo-400 hover:bg-indigo-500/20"
              >
                + Add question
              </button>
            </div>

            {questions.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/50 px-6 py-10 text-center">
                <p className="text-sm text-slate-400">
                  No questions added yet. Save this quiz as a draft or add your first question.
                </p>
                <button
                  type="button"
                  onClick={handleAddQuestion}
                  className="mt-4 cursor-pointer rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-700"
                >
                  + Add first question
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {questions.map((question, index) => (
                  <QuestionCard
                    key={question.localKey}
                    question={question}
                    index={index}
                    onChange={handleQuestionChange}
                    onRemove={handleRemoveQuestion}
                  />
                ))}
              </div>
            )}
          </section>

          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-800 pt-6">
            <Link
              to="/dashboard"
              className="inline-flex items-center justify-center rounded-lg border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-700"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={saving}
              className="cursor-pointer rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:ring-offset-2 focus:ring-offset-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? "Saving..." : isEditMode ? "Save changes" : "Save quiz"}
            </button>
          </div>
        </form>
      )}
    </HostLayout>
  );
}
