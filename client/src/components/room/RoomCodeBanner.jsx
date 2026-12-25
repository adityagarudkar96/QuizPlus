import { useState } from "react";

export function RoomCodeBanner({ roomCode }) {
  const [copiedTarget, setCopiedTarget] = useState("");

  const joinUrl = `${window.location.origin}/join/${roomCode}`;

  async function copyText(text, target) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTarget(target);
      window.setTimeout(() => {
        setCopiedTarget((prev) => (prev === target ? "" : prev));
      }, 2000);
    } catch {
      setCopiedTarget("");
    }
  }

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 sm:p-8">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
            Room Code
          </p>
          <p
            aria-label={`Room code ${roomCode}`}
            className="mt-2 font-mono text-4xl font-bold tracking-[0.25em] text-white sm:text-5xl"
          >
            {roomCode}
          </p>
          <p className="mt-2 text-sm text-slate-400">
            Players can join at{" "}
            <span className="font-mono text-slate-200">{joinUrl}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => copyText(roomCode, "code")}
            className="cursor-pointer rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:ring-offset-2 focus:ring-offset-slate-900"
          >
            {copiedTarget === "code" ? "Code copied!" : "Copy code"}
          </button>
          <button
            type="button"
            onClick={() => copyText(joinUrl, "link")}
            className="cursor-pointer rounded-lg border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-700"
          >
            {copiedTarget === "link" ? "Link copied!" : "Copy join link"}
          </button>
        </div>
      </div>
    </div>
  );
}
