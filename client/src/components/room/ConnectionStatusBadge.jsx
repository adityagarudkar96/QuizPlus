const STATUS_STYLES = {
  connected: {
    container: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
    dot: "bg-emerald-400",
    label: "Connected",
  },
  connecting: {
    container: "border-amber-500/30 bg-amber-500/10 text-amber-300",
    dot: "bg-amber-400 animate-pulse",
    label: "Reconnecting...",
  },
  disconnected: {
    container: "border-rose-500/30 bg-rose-500/10 text-rose-300",
    dot: "bg-rose-400",
    label: "Disconnected",
  },
};

export function ConnectionStatusBadge({ status = "disconnected" }) {
  const style = STATUS_STYLES[status] || STATUS_STYLES.disconnected;

  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${style.container}`}
    >
      <span className={`h-2 w-2 rounded-full ${style.dot}`} aria-hidden="true" />
      {style.label}
    </span>
  );
}
