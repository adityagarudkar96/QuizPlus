import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AnswerOptionGrid } from "../../components/game/AnswerOptionGrid";
import { AnswerRevealPanel } from "../../components/game/AnswerRevealPanel";
import { FinalResultsPanel } from "../../components/game/FinalResultsPanel";
import { LeaderboardPanel } from "../../components/game/LeaderboardPanel";
import { QuestionTimerBar } from "../../components/game/QuestionTimerBar";
import { ConnectionStatusBadge } from "../../components/room/ConnectionStatusBadge";
import { PlayerListPanel } from "../../components/room/PlayerListPanel";
import { SavedSessionPicker } from "../../components/room/SavedSessionPicker";
import { useCountdown } from "../../hooks/useCountdown";
import { submitAnswerRequest } from "../../services/game.service";
import {
  getSocketErrorMessage,
  leaveRoomRequest,
  reconnectPlayerRequest,
} from "../../services/room.service";
import { socket } from "../../services/socket";
import {
  getActiveTabPlayerId,
  getPlayerSessionById,
  getPlayerSessionsForRoom,
  removePlayerSession,
  removeSessionsForRoom,
  setActiveTabPlayerId,
} from "../../utils/playerSession";
import { normalizeRoomCode } from "../../utils/roomValidation";

function resolveInitialState(roomCode) {
  const tabPlayerId = getActiveTabPlayerId();
  if (tabPlayerId) {
    const session = getPlayerSessionById(tabPlayerId);
    if (session && session.roomCode.toUpperCase() === roomCode) {
      return { mode: "connecting", session, choices: [] };
    }
  }

  const roomSessions = getPlayerSessionsForRoom(roomCode);
  if (roomSessions.length === 1) {
    return { mode: "connecting", session: roomSessions[0], choices: [] };
  }
  if (roomSessions.length > 1) {
    return { mode: "choose", session: null, choices: roomSessions };
  }
  return { mode: "missing", session: null, choices: [] };
}

function PlayerLobbyInner({ roomCode }) {
  const navigate = useNavigate();
  const [initial] = useState(() => resolveInitialState(roomCode));

  const [mode, setMode] = useState(initial.mode); // connecting | choose | ready | error | missing
  const [session, setSession] = useState(initial.session);
  const [choices, setChoices] = useState(initial.choices);
  const [lobby, setLobby] = useState(null);
  const [status, setStatus] = useState("WAITING");
  const [error, setError] = useState("");
  const [connectionStatus, setConnectionStatus] = useState(
    socket.connected ? "connected" : "connecting"
  );
  const [leaving, setLeaving] = useState(false);
  const [busyPlayerId, setBusyPlayerId] = useState("");

  // Gameplay state
  const [question, setQuestion] = useState(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [selectedOptionIndex, setSelectedOptionIndex] = useState(null);
  const [submittingAnswer, setSubmittingAnswer] = useState(false);
  const [answerLocked, setAnswerLocked] = useState(false);
  const [myAnswerResult, setMyAnswerResult] = useState(null);
  const [myScore, setMyScore] = useState(0);
  const [reveal, setReveal] = useState(null);
  const [leaderboard, setLeaderboard] = useState(null);
  const [results, setResults] = useState(null);

  const sessionRef = useRef(session);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const countdown = useCountdown({
    endsAt: question?.endsAt || null,
    clockOffsetMs,
    timeLimitSeconds: question?.timeLimit || 20,
    active: mode === "ready" && status === "QUESTION_ACTIVE",
  });

  const applyGameSnapshot = useCallback((game) => {
    if (!game) {
      setQuestion(null);
      setReveal(null);
      setLeaderboard(null);
      setResults(null);
      setMyAnswerResult(null);
      setSelectedOptionIndex(null);
      setAnswerLocked(false);
      return;
    }

    setStatus(game.status);
    if (typeof game.serverNow === "number") {
      setClockOffsetMs(game.serverNow - Date.now());
    }
    if (typeof game.score === "number") {
      setMyScore(game.score);
    }
    if (game.question) {
      setQuestion(game.question);
    }

    if (game.status === "QUESTION_ACTIVE") {
      setReveal(null);
      setMyAnswerResult(null);
      if (game.myAnswer && typeof game.myAnswer.selectedOptionIndex === "number") {
        setSelectedOptionIndex(game.myAnswer.selectedOptionIndex);
        setAnswerLocked(true);
      } else {
        setSelectedOptionIndex(null);
        setAnswerLocked(false);
      }
    } else if (game.status === "QUESTION_REVEAL") {
      setReveal(game.reveal || null);
      setLeaderboard(game.leaderboard || null);
      if (game.myAnswer) {
        setMyAnswerResult(game.myAnswer);
        setSelectedOptionIndex(game.myAnswer.selectedOptionIndex ?? null);
        setAnswerLocked(true);
      }
    } else if (game.status === "COMPLETED") {
      setResults(game.results || null);
    }
  }, []);

  const reconnectWithSession = useCallback(
    async (targetSession) => {
      if (!targetSession) return;
      setConnectionStatus("connecting");
      setError("");
      setBusyPlayerId(targetSession.playerId);

      try {
        const result = await reconnectPlayerRequest({
          roomCode: targetSession.roomCode,
          playerId: targetSession.playerId,
          sessionToken: targetSession.sessionToken,
        });

        setActiveTabPlayerId(targetSession.playerId);
        setSession(targetSession);
        setLobby(result.lobby);
        setStatus(result.status || "WAITING");
        if (result.game) {
          applyGameSnapshot(result.game);
        }
        setConnectionStatus("connected");
        setMode("ready");
      } catch (err) {
        if (err?.code === "INVALID_SESSION" || err?.code === "ROOM_NOT_FOUND") {
          removePlayerSession(targetSession.playerId);
          const remaining = getPlayerSessionsForRoom(roomCode);
          setSession(null);
          setChoices(remaining);
        }
        setError(getSocketErrorMessage(err, "Unable to reconnect to this room."));
        setConnectionStatus(socket.connected ? "connected" : "disconnected");
        setMode("error");
      } finally {
        setBusyPlayerId("");
      }
    },
    [applyGameSnapshot, roomCode]
  );

  useEffect(() => {
    if (initial.mode !== "connecting" || !initial.session) {
      return;
    }
    let active = true;
    const targetSession = initial.session;

    async function autoReconnect() {
      try {
        const result = await reconnectPlayerRequest({
          roomCode: targetSession.roomCode,
          playerId: targetSession.playerId,
          sessionToken: targetSession.sessionToken,
        });
        if (!active) return;
        setActiveTabPlayerId(targetSession.playerId);
        setSession(targetSession);
        setLobby(result.lobby);
        setStatus(result.status || "WAITING");
        if (result.game) {
          applyGameSnapshot(result.game);
        }
        setConnectionStatus("connected");
        setMode("ready");
      } catch (err) {
        if (!active) return;
        if (err?.code === "INVALID_SESSION" || err?.code === "ROOM_NOT_FOUND") {
          removePlayerSession(targetSession.playerId);
          setSession(null);
          setChoices(getPlayerSessionsForRoom(roomCode));
        }
        setError(getSocketErrorMessage(err, "Unable to reconnect to this room."));
        setConnectionStatus(socket.connected ? "connected" : "disconnected");
        setMode("error");
      }
    }

    autoReconnect();
    return () => {
      active = false;
    };
  }, [applyGameSnapshot, initial.mode, initial.session, roomCode]);

  useEffect(() => {
    function handleRoomUpdated(payload) {
      if (payload?.roomCode !== roomCode) return;
      setLobby(payload);
      if (payload.status) {
        setStatus(payload.status);
      }
    }

    function handleRoomClosed(payload) {
      if (payload?.roomCode === roomCode) {
        removeSessionsForRoom(roomCode);
        navigate("/join", {
          replace: true,
          state: { notice: payload.message || `Room ${roomCode} was closed by the host.` },
        });
      }
    }

    function handleGameStarted(payload) {
      if (payload?.roomCode !== roomCode) return;
      setStatus("QUESTION_ACTIVE");
      setReveal(null);
      setLeaderboard(null);
      setResults(null);
      setMyScore(0);
    }

    function handleQuestion(payload) {
      setStatus("QUESTION_ACTIVE");
      setQuestion(payload);
      setReveal(null);
      setMyAnswerResult(null);
      setSelectedOptionIndex(null);
      setAnswerLocked(false);
      setSubmittingAnswer(false);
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

    function handleAnswerReveal(payload) {
      setStatus("QUESTION_REVEAL");
      setReveal(payload);
      setAnswerLocked(true);
    }

    function handleAnswerResult(payload) {
      setMyAnswerResult(payload);
      if (typeof payload?.totalScore === "number") {
        setMyScore(payload.totalScore);
      }
      if (payload && Object.prototype.hasOwnProperty.call(payload, "selectedOptionIndex")) {
        setSelectedOptionIndex(payload.selectedOptionIndex);
      }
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
      setConnectionStatus("connected");
      if (sessionRef.current) {
        reconnectWithSession(sessionRef.current);
      }
    }

    function handleDisconnect() {
      setConnectionStatus("disconnected");
    }

    socket.on("room:updated", handleRoomUpdated);
    socket.on("room:closed", handleRoomClosed);
    socket.on("game:started", handleGameStarted);
    socket.on("game:question", handleQuestion);
    socket.on("game:timer", handleTimer);
    socket.on("game:answer-reveal", handleAnswerReveal);
    socket.on("game:answer-result", handleAnswerResult);
    socket.on("game:leaderboard", handleLeaderboard);
    socket.on("game:completed", handleGameCompleted);
    socket.on("game:result-persisted", handleResultPersisted);
    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);

    return () => {
      socket.off("room:updated", handleRoomUpdated);
      socket.off("room:closed", handleRoomClosed);
      socket.off("game:started", handleGameStarted);
      socket.off("game:question", handleQuestion);
      socket.off("game:timer", handleTimer);
      socket.off("game:answer-reveal", handleAnswerReveal);
      socket.off("game:answer-result", handleAnswerResult);
      socket.off("game:leaderboard", handleLeaderboard);
      socket.off("game:completed", handleGameCompleted);
      socket.off("game:result-persisted", handleResultPersisted);
      socket.off("connect", handleConnect);
      socket.off("disconnect", handleDisconnect);
    };
  }, [navigate, reconnectWithSession, roomCode]);

  async function handleSelectOption(optionIndex) {
    if (!question || answerLocked || submittingAnswer || status !== "QUESTION_ACTIVE") {
      return;
    }

    setSelectedOptionIndex(optionIndex);
    setSubmittingAnswer(true);
    setError("");

    try {
      await submitAnswerRequest({
        roomCode,
        questionIndex: question.questionIndex,
        selectedOptionIndex: optionIndex,
      });
      setAnswerLocked(true);
    } catch (err) {
      if (err?.code === "ALREADY_ANSWERED" || err?.code === "ANSWER_EXPIRED") {
        setAnswerLocked(true);
      } else {
        setSelectedOptionIndex(null);
      }
      setError(getSocketErrorMessage(err, "Unable to submit your answer."));
    } finally {
      setSubmittingAnswer(false);
    }
  }

  async function handleLeaveRoom() {
    if (!session || leaving) return;
    setLeaving(true);
    setError("");
    try {
      await leaveRoomRequest({
        roomCode: session.roomCode,
        playerId: session.playerId,
        sessionToken: session.sessionToken,
      });
      removePlayerSession(session.playerId);
      navigate("/join", {
        replace: true,
        state: { notice: `You left room ${roomCode}.` },
      });
    } catch (err) {
      if (err?.code === "INVALID_SESSION" || err?.code === "ROOM_NOT_FOUND") {
        removePlayerSession(session.playerId);
        navigate("/join", {
          replace: true,
          state: { notice: `Room ${roomCode} is no longer active.` },
        });
        return;
      }
      setError(getSocketErrorMessage(err, "Unable to leave room."));
      setLeaving(false);
    }
  }

  function handleExitCompleted() {
    if (session) {
      removePlayerSession(session.playerId);
    }
    navigate("/join", { replace: true });
  }

  function handleRemoveSaved(target) {
    removePlayerSession(target.playerId);
    const updated = getPlayerSessionsForRoom(roomCode);
    setChoices(updated);
    if (updated.length === 0) {
      setMode("missing");
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              to="/join"
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-sm font-bold text-white shadow-sm shadow-indigo-600/30"
            >
              QP
            </Link>
            <div>
              <p className="text-sm font-bold leading-tight text-white">QuizPulse</p>
              <p className="text-xs text-slate-400">
                Room {roomCode}
                {session?.nickname ? ` · ${session.nickname}` : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {mode === "ready" && status !== "WAITING" && (
              <span className="rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 font-mono text-xs font-semibold text-indigo-200 tabular-nums">
                {myScore} pts
              </span>
            )}
            <ConnectionStatusBadge status={connectionStatus} />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        {mode === "connecting" && (
          <div className="flex items-center justify-center rounded-2xl border border-slate-800 bg-slate-900 px-6 py-16 text-sm text-slate-400">
            <span className="mr-3 h-4 w-4 animate-spin rounded-full border-2 border-indigo-400 border-t-transparent" />
            Restoring your player session...
          </div>
        )}

        {mode === "choose" && (
          <div className="mx-auto max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-6 sm:p-8">
            <h1 className="text-xl font-bold text-white">Choose your player session</h1>
            <p className="mt-1.5 text-sm text-slate-400">
              Multiple saved sessions were found for room{" "}
              <span className="font-mono font-semibold text-white">{roomCode}</span>. Pick which
              player to restore in this tab.
            </p>

            <div className="mt-6">
              <SavedSessionPicker
                title="Saved players in this room"
                description="Your other player sessions will remain untouched."
                sessions={choices}
                onSelect={reconnectWithSession}
                onRemove={handleRemoveSaved}
                busyPlayerId={busyPlayerId}
              />
            </div>

            <div className="mt-6 border-t border-slate-800 pt-5 text-center">
              <Link
                to={`/join/${roomCode}`}
                className="text-sm font-medium text-indigo-400 hover:text-indigo-300"
              >
                Or join as a new player
              </Link>
            </div>
          </div>
        )}

        {mode === "missing" && (
          <div className="mx-auto max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 text-center sm:p-8">
            <h1 className="text-xl font-bold text-white">No active session for {roomCode}</h1>
            <p className="mt-2 text-sm text-slate-400">
              Enter a nickname on the join page to enter this room lobby.
            </p>
            <Link
              to={`/join/${roomCode}`}
              className="mt-5 inline-flex items-center justify-center rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500"
            >
              Join room {roomCode}
            </Link>
          </div>
        )}

        {mode === "error" && (
          <div className="mx-auto max-w-lg rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 sm:p-8">
            <h1 className="text-lg font-semibold text-white">
              {error?.toLowerCase().includes("expired") || error?.toLowerCase().includes("not found")
                ? "Session expired"
                : "Could not restore session"}
            </h1>
            <p className="mt-2 text-sm text-rose-200">{error}</p>
            {(error?.toLowerCase().includes("expired") || error?.toLowerCase().includes("not found")) && (
              <p className="mt-2 text-xs text-slate-300">
                Completed player sessions expire automatically after the 15-minute post-game window.
                Ask your host for the final standings if the game has already ended.
              </p>
            )}

            {choices.length > 0 && (
              <div className="mt-6 border-t border-rose-500/20 pt-5">
                <SavedSessionPicker
                  title="Other saved sessions for this room"
                  description="Pick another saved player to resume instead."
                  sessions={choices}
                  onSelect={reconnectWithSession}
                  onRemove={handleRemoveSaved}
                  busyPlayerId={busyPlayerId}
                />
              </div>
            )}

            <div className="mt-6 flex flex-wrap items-center gap-3">
              {session && (
                <button
                  type="button"
                  onClick={() => reconnectWithSession(session)}
                  className="cursor-pointer rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-500"
                >
                  Retry reconnect
                </button>
              )}
              <Link
                to={`/join/${roomCode}`}
                className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-700"
              >
                Back to join page
              </Link>
            </div>
          </div>
        )}

        {mode === "ready" && lobby && session && (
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
                <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6 sm:p-8">
                  <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
                        Waiting Lobby
                      </p>
                      <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                        You&apos;re in, {session.nickname}!
                      </h1>
                      <p className="mt-2 text-sm text-slate-400">
                        Waiting for the host to start{" "}
                        <span className="font-medium text-slate-200">{lobby.quizTitle}</span>. Keep
                        this page open — your spot is saved if you refresh.
                      </p>
                    </div>

                    <div className="flex flex-col items-start gap-2 sm:items-end">
                      <span className="rounded-full border border-slate-700 bg-slate-800 px-3 py-1 font-mono text-xs font-semibold tracking-[0.15em] text-slate-200">
                        {lobby.roomCode}
                      </span>
                      <button
                        type="button"
                        disabled={leaving}
                        onClick={handleLeaveRoom}
                        className="cursor-pointer rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-sm font-medium text-rose-200 transition hover:border-rose-500/50 hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {leaving ? "Leaving..." : "Leave room"}
                      </button>
                    </div>
                  </div>
                </section>

                <PlayerListPanel
                  players={lobby.players}
                  playerCount={lobby.playerCount}
                  maxPlayers={lobby.maxPlayers}
                  currentPlayerId={session.playerId}
                />
              </>
            )}

            {status === "QUESTION_ACTIVE" && question && (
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

                <AnswerOptionGrid
                  options={question.options}
                  selectedOptionIndex={selectedOptionIndex}
                  interactive
                  disabled={answerLocked || submittingAnswer}
                  submitting={submittingAnswer}
                  onSelect={handleSelectOption}
                />

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4">
                  <p className="text-sm text-slate-400">
                    {answerLocked
                      ? "Answer locked in! Waiting for the question to close..."
                      : "Select one answer before the timer reaches zero."}
                  </p>
                  <button
                    type="button"
                    disabled={leaving}
                    onClick={handleLeaveRoom}
                    className="cursor-pointer rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-1.5 text-xs font-medium text-rose-200 transition hover:border-rose-500/50 hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {leaving ? "Leaving..." : "Leave game"}
                  </button>
                </div>
              </section>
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
                    selectedOptionIndex={selectedOptionIndex}
                    correctOptionIndex={reveal?.correctOptionIndex ?? null}
                    interactive={false}
                  />

                  <AnswerRevealPanel reveal={reveal} myAnswer={myAnswerResult} />

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4">
                    <p className="text-sm text-slate-400">
                      Waiting for the host to continue...
                    </p>
                    <button
                      type="button"
                      disabled={leaving}
                      onClick={handleLeaveRoom}
                      className="cursor-pointer rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-1.5 text-xs font-medium text-rose-200 transition hover:border-rose-500/50 hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {leaving ? "Leaving..." : "Leave game"}
                    </button>
                  </div>
                </section>

                <LeaderboardPanel
                  players={leaderboard?.players || []}
                  totalPlayers={leaderboard?.totalPlayers || lobby.playerCount}
                  currentPlayerId={session.playerId}
                  title="Current Standings"
                />
              </>
            )}

            {status === "COMPLETED" && (
              <FinalResultsPanel
                results={results}
                currentPlayerId={session.playerId}
                actionLabel="Join another quiz"
                onActionClick={handleExitCompleted}
              />
            )}
          </div>
        )}
      </main>
    </div>
  );
}

export function PlayerLobbyPage() {
  const { roomCode: rawRoomCode } = useParams();
  const roomCode = normalizeRoomCode(rawRoomCode);

  return <PlayerLobbyInner key={roomCode} roomCode={roomCode} />;
}
