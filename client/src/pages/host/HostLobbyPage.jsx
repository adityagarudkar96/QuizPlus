import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AnswerOptionGrid } from "../../components/game/AnswerOptionGrid";
import { AnswerProgressBar } from "../../components/game/AnswerProgressBar";
import { AnswerRevealPanel } from "../../components/game/AnswerRevealPanel";
import { FinalResultsPanel } from "../../components/game/FinalResultsPanel";
import { LeaderboardPanel } from "../../components/game/LeaderboardPanel";
import { QuestionTimerBar } from "../../components/game/QuestionTimerBar";
import { CloseRoomModal } from "../../components/room/CloseRoomModal";
import { ConnectionStatusBadge } from "../../components/room/ConnectionStatusBadge";
import { PlayerListPanel } from "../../components/room/PlayerListPanel";
import { RoomCodeBanner } from "../../components/room/RoomCodeBanner";
import { useCountdown } from "../../hooks/useCountdown";
import { HostLayout } from "../../layouts/HostLayout";
import { nextQuestionRequest, startGameRequest } from "../../services/game.service";
import {
  closeRoomRequest,
  getSocketErrorMessage,
  rejoinHostRoomRequest,
} from "../../services/room.service";
import { socket } from "../../services/socket";
import { normalizeRoomCode } from "../../utils/roomValidation";

function statusBadgeLabel(status) {
  switch (status) {
    case "QUESTION_ACTIVE":
      return "LIVE QUESTION";
    case "QUESTION_REVEAL":
      return "REVEAL";
    case "COMPLETED":
      return "COMPLETED";
    default:
      return "WAITING";
  }
}

export function HostLobbyPage() {
  const { roomCode: rawRoomCode } = useParams();
  const roomCode = normalizeRoomCode(rawRoomCode);
  const navigate = useNavigate();

  const [lobby, setLobby] = useState(null);
  const [status, setStatus] = useState("WAITING");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [connectionStatus, setConnectionStatus] = useState(
    socket.connected ? "connected" : "connecting"
  );

  // Gameplay state
  const [question, setQuestion] = useState(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [answeredCount, setAnsweredCount] = useState(0);
  const [eligiblePlayers, setEligiblePlayers] = useState(0);
  const [reveal, setReveal] = useState(null);
  const [leaderboard, setLeaderboard] = useState(null);
  const [results, setResults] = useState(null);

  const [starting, setStarting] = useState(false);
  const [advancing, setAdvancing] = useState(false);

  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [closeError, setCloseError] = useState("");

  const countdown = useCountdown({
    endsAt: question?.endsAt || null,
    clockOffsetMs,
    timeLimitSeconds: question?.timeLimit || 20,
    active: status === "QUESTION_ACTIVE",
  });

  useEffect(() => {
    let active = true;

    function applyGameSnapshot(game) {
      if (!game) {
        setQuestion(null);
        setReveal(null);
        setLeaderboard(null);
        setResults(null);
        return;
      }

      setStatus(game.status);
      if (typeof game.serverNow === "number") {
        setClockOffsetMs(game.serverNow - Date.now());
      }
      if (typeof game.answeredCount === "number") {
        setAnsweredCount(game.answeredCount);
      }
      if (typeof game.eligiblePlayers === "number") {
        setEligiblePlayers(game.eligiblePlayers);
      }
      if (game.question) {
        setQuestion(game.question);
      }
      setReveal(game.reveal || null);
      setLeaderboard(game.leaderboard || null);
      setResults(game.results || null);
    }

    async function syncRoom() {
      if (!active) return;
      setConnectionStatus("connecting");
      setError("");
      try {
        const data = await rejoinHostRoomRequest(roomCode);
        if (!active) return;
        setLobby(data);
        setStatus(data.status || "WAITING");
        setEligiblePlayers(
          typeof data.eligiblePlayers === "number" ? data.eligiblePlayers : data.playerCount || 0
        );
        if (data.game) {
          applyGameSnapshot(data.game);
        }
        setConnectionStatus("connected");
        setLoading(false);
      } catch (err) {
        if (!active) return;
        setError(getSocketErrorMessage(err, "Unable to load this room."));
        setConnectionStatus(socket.connected ? "connected" : "disconnected");
        setLoading(false);
      }
    }

    function handleRoomUpdated(payload) {
      if (payload?.roomCode !== roomCode) return;
      setLobby(payload);
      if (typeof payload.eligiblePlayers === "number") {
        setEligiblePlayers(payload.eligiblePlayers);
      }
      if (payload.status) {
        setStatus(payload.status);
      }
    }

    function handleRoomClosed(payload) {
      if (payload?.roomCode === roomCode) {
        navigate("/dashboard", {
          replace: true,
          state: { notice: `Room ${roomCode} has been closed.` },
        });
      }
    }

    function handleGameStarted(payload) {
      if (payload?.roomCode !== roomCode) return;
      setStatus("QUESTION_ACTIVE");
      setAnsweredCount(0);
      if (typeof payload.eligiblePlayers === "number") {
        setEligiblePlayers(payload.eligiblePlayers);
      }
      setReveal(null);
      setLeaderboard(null);
      setResults(null);
    }

    function handleQuestion(payload) {
      setStatus("QUESTION_ACTIVE");
      setQuestion(payload);
      setReveal(null);
      setAnsweredCount(0);
      setError("");
      if (typeof payload?.serverNow === "number") {
        setClockOffsetMs(payload.serverNow - Date.now());
      }
    }

    function handleTimer(payload) {
      if (typeof payload?.serverNow === "number") {
        setClockOffsetMs(payload.serverNow - Date.now());
      }
      if (typeof payload?.endsAt === "number") {
        setQuestion((prev) => (prev ? { ...prev, endsAt: payload.endsAt } : prev));
      }
    }

    function handleAnswerSubmitted(payload) {
      if (typeof payload?.answeredCount === "number") {
        setAnsweredCount(payload.answeredCount);
      }
      if (typeof payload?.eligiblePlayers === "number") {
        setEligiblePlayers(payload.eligiblePlayers);
      }
    }

    function handleAnswerReveal(payload) {
      setStatus("QUESTION_REVEAL");
      setReveal(payload);
    }

    function handleLeaderboard(payload) {
      setLeaderboard(payload);
    }

    function handleGameCompleted(payload) {
      setStatus("COMPLETED");
      setResults(payload);
    }

    function handleResultPersisted(payload) {
      if (payload?.roomCode !== roomCode) return;
      setResults((prev) => {
        if (!prev || (prev.gameId && payload.gameId && prev.gameId !== payload.gameId)) {
          return prev;
        }
        return {
          ...prev,
          persisted: true,
          resultId: payload.resultId || prev.resultId || null,
        };
      });
    }

    function handleConnect() {
      if (active) {
        setConnectionStatus("connected");
        syncRoom();
      }
    }

    function handleDisconnect() {
      if (active) {
        setConnectionStatus("disconnected");
      }
    }

    socket.on("room:updated", handleRoomUpdated);
    socket.on("room:closed", handleRoomClosed);
    socket.on("game:started", handleGameStarted);
    socket.on("game:question", handleQuestion);
    socket.on("game:timer", handleTimer);
    socket.on("game:answer-submitted", handleAnswerSubmitted);
    socket.on("game:answer-reveal", handleAnswerReveal);
    socket.on("game:leaderboard", handleLeaderboard);
    socket.on("game:completed", handleGameCompleted);
    socket.on("game:result-persisted", handleResultPersisted);
    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);

    syncRoom();

    return () => {
      active = false;
      socket.off("room:updated", handleRoomUpdated);
      socket.off("room:closed", handleRoomClosed);
      socket.off("game:started", handleGameStarted);
      socket.off("game:question", handleQuestion);
      socket.off("game:timer", handleTimer);
      socket.off("game:answer-submitted", handleAnswerSubmitted);
      socket.off("game:answer-reveal", handleAnswerReveal);
      socket.off("game:leaderboard", handleLeaderboard);
      socket.off("game:completed", handleGameCompleted);
      socket.off("game:result-persisted", handleResultPersisted);
      socket.off("connect", handleConnect);
      socket.off("disconnect", handleDisconnect);
    };
  }, [navigate, roomCode]);

  async function handleConfirmClose() {
    setClosing(true);
    setCloseError("");
    try {
      await closeRoomRequest(roomCode);
      setCloseModalOpen(false);
      navigate("/dashboard", {
        replace: true,
        state: { notice: `Closed room ${roomCode}.` },
      });
    } catch (err) {
      setCloseError(getSocketErrorMessage(err, "Unable to close this room."));
    } finally {
      setClosing(false);
    }
  }

  async function handleStartGame() {
    if (!lobby || lobby.playerCount === 0 || starting) {
      return;
    }
    setStarting(true);
    setError("");
    try {
      await startGameRequest(roomCode);
    } catch (err) {
      setError(getSocketErrorMessage(err, "Unable to start game."));
    } finally {
      setStarting(false);
    }
  }

  async function handleNextQuestion() {
    if (!question || advancing) {
      return;
    }
    setAdvancing(true);
    setError("");
    try {
      await nextQuestionRequest({
        roomCode,
        expectedQuestionIndex: question.questionIndex,
      });
    } catch (err) {
      setError(getSocketErrorMessage(err, "Unable to advance game."));
    } finally {
      setAdvancing(false);
    }
  }

  const isLastQuestion =
    question && question.questionIndex + 1 >= question.totalQuestions;

  return (
    <HostLayout subtitle={status === "WAITING" ? "Host Lobby" : "Live Quiz Host"}>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/dashboard"
            className="text-sm font-medium text-indigo-400 transition hover:text-indigo-300"
          >
            &larr; Back to dashboard
          </Link>
          <span className="text-slate-700" aria-hidden="true">
            |
          </span>
          <span className="rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-0.5 text-xs font-medium text-indigo-300">
            {statusBadgeLabel(status)}
          </span>
          {lobby?.roomCode && (
            <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 font-mono text-xs font-semibold tracking-wider text-slate-200">
              {lobby.roomCode}
            </span>
          )}
        </div>

        <ConnectionStatusBadge status={connectionStatus} />
      </div>

      {loading && (
        <div className="flex items-center justify-center rounded-2xl border border-slate-800 bg-slate-900 px-6 py-16 text-sm text-slate-400">
          <span className="mr-3 h-4 w-4 animate-spin rounded-full border-2 border-indigo-400 border-t-transparent" />
          Connecting to room {roomCode}...
        </div>
      )}

      {!loading && error && !lobby && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-200"
        >
          <p className="font-semibold text-white">Could not open room</p>
          <p className="mt-1">{error}</p>
          <div className="mt-5 flex items-center gap-3">
            <Link
              to="/dashboard"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-500"
            >
              Return to dashboard
            </Link>
          </div>
        </div>
      )}

      {!loading && lobby && (
        <div className="space-y-6">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
            >
              {error}
            </div>
          )}

          {status === "WAITING" && (
            <>
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Selected Quiz
                    </p>
                    <h1 className="mt-1 text-2xl font-bold tracking-tight text-white">
                      {lobby.quizTitle}
                    </h1>
                    <p className="mt-1 text-sm text-slate-400">
                      {lobby.totalQuestions}{" "}
                      {lobby.totalQuestions === 1 ? "question" : "questions"} ready
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={lobby.playerCount === 0 || starting}
                      onClick={handleStartGame}
                      className="cursor-pointer rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:ring-offset-2 focus:ring-offset-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {starting ? "Starting..." : "Start game"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCloseError("");
                        setCloseModalOpen(true);
                      }}
                      className="cursor-pointer rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm font-medium text-rose-200 transition hover:border-rose-500/50 hover:bg-rose-500/20"
                    >
                      Close room
                    </button>
                  </div>
                </div>

                {lobby.playerCount === 0 && (
                  <p className="mt-3 text-xs text-slate-500">
                    Start game stays disabled until at least one player joins the lobby.
                  </p>
                )}
              </div>

              <RoomCodeBanner roomCode={lobby.roomCode} />

              <PlayerListPanel
                players={lobby.players}
                playerCount={lobby.playerCount}
                maxPlayers={lobby.maxPlayers}
              />
            </>
          )}

          {status === "QUESTION_ACTIVE" && question && (
            <>
              <section className="space-y-6 rounded-2xl border border-slate-800 bg-slate-900 p-6 sm:p-8">
                <QuestionTimerBar
                  questionIndex={question.questionIndex}
                  totalQuestions={question.totalQuestions}
                  remainingSeconds={countdown.remainingSeconds}
                  progress={countdown.progress}
                />

                <h1 className="text-2xl font-bold leading-snug text-white sm:text-3xl">
                  {question.questionText}
                </h1>

                <AnswerOptionGrid options={question.options} interactive={false} />

                <AnswerProgressBar
                  answeredCount={answeredCount}
                  eligiblePlayers={eligiblePlayers}
                />
              </section>

              <PlayerListPanel
                players={lobby.players}
                playerCount={lobby.playerCount}
                maxPlayers={lobby.maxPlayers}
              />
            </>
          )}

          {status === "QUESTION_REVEAL" && question && (
            <>
              <section className="space-y-6 rounded-2xl border border-slate-800 bg-slate-900 p-6 sm:p-8">
                <QuestionTimerBar
                  questionIndex={question.questionIndex}
                  totalQuestions={question.totalQuestions}
                  remainingSeconds={0}
                  progress={0}
                  isReveal
                />

                <h1 className="text-2xl font-bold leading-snug text-white sm:text-3xl">
                  {question.questionText}
                </h1>

                <AnswerOptionGrid
                  options={question.options}
                  correctOptionIndex={reveal?.correctOptionIndex ?? null}
                  interactive={false}
                />

                <AnswerRevealPanel reveal={reveal} />

                <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-800 pt-5">
                  <button
                    type="button"
                    disabled={advancing}
                    onClick={handleNextQuestion}
                    className="cursor-pointer rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:ring-offset-2 focus:ring-offset-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {advancing
                      ? isLastQuestion
                        ? "Finishing..."
                        : "Loading..."
                      : isLastQuestion
                        ? "Finish game"
                        : "Next question"}
                  </button>
                </div>
              </section>

              <LeaderboardPanel
                players={leaderboard?.players || []}
                totalPlayers={leaderboard?.totalPlayers || lobby.playerCount}
                title="Current Standings"
              />
            </>
          )}

          {status === "COMPLETED" && (
            <FinalResultsPanel
              results={results}
              isHost
              actionLabel="Back to dashboard"
              actionTo="/dashboard"
            />
          )}
        </div>
      )}

      {closeModalOpen && (
        <CloseRoomModal
          roomCode={roomCode}
          closing={closing}
          error={closeError}
          onCancel={() => {
            if (!closing) {
              setCloseError("");
              setCloseModalOpen(false);
            }
          }}
          onConfirm={handleConfirmClose}
        />
      )}
    </HostLayout>
  );
}
