import { useEffect, useState } from "react";

function computeRemaining(endsAt, clockOffsetMs, timeLimitSeconds) {
  if (!endsAt) {
    return {
      remainingMs: 0,
      remainingSeconds: 0,
      progress: 0,
    };
  }

  const estimatedServerNow = Date.now() + clockOffsetMs;
  const remainingMs = Math.max(0, endsAt - estimatedServerNow);
  const remainingSeconds = Math.ceil(remainingMs / 1000);
  const totalMs = Math.max(1000, (timeLimitSeconds || 1) * 1000);
  const progress = Math.max(0, Math.min(1, remainingMs / totalMs));

  return { remainingMs, remainingSeconds, progress };
}

/**
 * Visual-only countdown synced to the authoritative server deadline (`endsAt`).
 * Never used to decide whether an answer is accepted — the server enforces the deadline.
 */
export function useCountdown({ endsAt, clockOffsetMs = 0, timeLimitSeconds = 20, active = true }) {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!active || !endsAt) {
      return undefined;
    }

    const interval = window.setInterval(() => {
      setTick((t) => t + 1);
    }, 200);

    return () => {
      window.clearInterval(interval);
    };
  }, [active, endsAt]);

  // `tick` forces periodic recomputation against Date.now() + clockOffsetMs
  void tick;
  return computeRemaining(endsAt, clockOffsetMs, timeLimitSeconds);
}
