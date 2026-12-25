import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { SavedSessionPicker } from "../../components/room/SavedSessionPicker";
import { getSocketErrorMessage, joinRoomRequest } from "../../services/room.service";
import {
  getAllPlayerSessions,
  removePlayerSession,
  savePlayerSession,
  setActiveTabPlayerId,
} from "../../utils/playerSession";
import {
  NICKNAME_MAX_LENGTH,
  ROOM_CODE_LENGTH,
  normalizeNickname,
  normalizeRoomCode,
  validateNickname,
  validateRoomCode,
} from "../../utils/roomValidation";

export function JoinRoomPage() {
  const { roomCode: paramRoomCode } = useParams();
  const location = useLocation();
  const navigate = useNavigate();

  const initialCode = normalizeRoomCode(paramRoomCode || "");
  const [roomCode, setRoomCode] = useState(initialCode);
  const [nickname, setNickname] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(location.state?.notice || "");
  const [submitting, setSubmitting] = useState(false);
  const [savedSessions, setSavedSessions] = useState(() => getAllPlayerSessions());

  useEffect(() => {
    if (location.state?.notice) {
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.pathname, location.state, navigate]);

  const normalizedInputCode = normalizeRoomCode(roomCode);
  const prioritizedSessions = normalizedInputCode
    ? [
        ...savedSessions.filter((s) => s.roomCode === normalizedInputCode),
        ...savedSessions.filter((s) => s.roomCode !== normalizedInputCode),
      ]
    : savedSessions;

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setNotice("");

    const codeError = validateRoomCode(roomCode);
    if (codeError) {
      setError(codeError);
      return;
    }

    const nameError = validateNickname(nickname);
    if (nameError) {
      setError(nameError);
      return;
    }

    const cleanCode = normalizeRoomCode(roomCode);
    const cleanNickname = normalizeNickname(nickname);

    setSubmitting(true);
    try {
      const result = await joinRoomRequest({
        roomCode: cleanCode,
        nickname: cleanNickname,
      });

      savePlayerSession({
        playerId: result.playerId,
        sessionToken: result.sessionToken,
        roomCode: result.roomCode,
        nickname: result.nickname,
      });

      navigate(`/play/${result.roomCode}`, { replace: true });
    } catch (err) {
      setError(getSocketErrorMessage(err, "Unable to join this room."));
    } finally {
      setSubmitting(false);
    }
  }

  function handleResumeSession(session) {
    setActiveTabPlayerId(session.playerId);
    navigate(`/play/${session.roomCode}`);
  }

  function handleRemoveSession(session) {
    removePlayerSession(session.playerId);
    setSavedSessions(getAllPlayerSessions());
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-950 px-4 py-12">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full bg-indigo-600/20 blur-3xl"
      />

      <div className="relative w-full max-w-lg">
        <div className="mb-8 text-center">
          <Link
            to="/join"
            className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 text-lg font-bold text-white shadow-lg shadow-indigo-600/30"
          >
            QP
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-white">Join a live quiz</h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Enter your 6-character room code and pick a nickname to join the lobby.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-6 shadow-2xl shadow-black/40 backdrop-blur sm:p-8">
          {notice && (
            <div
              role="status"
              className="mb-5 flex items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200"
            >
              <span>{notice}</span>
              <button
                type="button"
                onClick={() => setNotice("")}
                className="cursor-pointer text-xs font-medium text-amber-300 hover:text-amber-100"
              >
                Dismiss
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            {error && (
              <div
                role="alert"
                className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
              >
                {error}
              </div>
            )}

            <div>
              <label htmlFor="roomCode" className="mb-1.5 block text-sm font-medium text-slate-200">
                Room code
              </label>
              <input
                id="roomCode"
                name="roomCode"
                type="text"
                autoComplete="off"
                maxLength={ROOM_CODE_LENGTH}
                required
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                placeholder="AB23CD"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 font-mono text-base font-semibold tracking-[0.2em] text-white uppercase placeholder-slate-500 transition outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label htmlFor="nickname" className="text-sm font-medium text-slate-200">
                  Nickname
                </label>
                <span className="text-xs text-slate-500">
                  {[...normalizeNickname(nickname)].length} / {NICKNAME_MAX_LENGTH}
                </span>
              </div>
              <input
                id="nickname"
                name="nickname"
                type="text"
                autoComplete="off"
                maxLength={NICKNAME_MAX_LENGTH + 4}
                required
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="Enter your display name"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 transition outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30"
              />
              <p className="mt-1.5 text-xs text-slate-500">
                2–20 characters. Letters, numbers, spaces, hyphens, underscores, periods, and
                apostrophes.
              </p>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full cursor-pointer rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:ring-offset-2 focus:ring-offset-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? "Joining room..." : "Join as new player"}
            </button>
          </form>

          {prioritizedSessions.length > 0 && (
            <div className="mt-7 border-t border-slate-800 pt-6">
              <SavedSessionPicker
                title="Saved player sessions"
                description="Resume an existing player without overwriting your other saved sessions."
                sessions={prioritizedSessions}
                onSelect={handleResumeSession}
                onRemove={handleRemoveSession}
              />
            </div>
          )}
        </div>

        <p className="mt-6 text-center text-sm text-slate-400">
          Hosting a quiz?{" "}
          <Link to="/login" className="font-medium text-indigo-400 hover:text-indigo-300">
            Host sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
