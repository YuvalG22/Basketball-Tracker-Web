export default function LiveIndicator({ label, showLabel = false }) {
  return <span className="inline-flex shrink-0 items-center gap-2" title={label}>
    <span className="live-dot" aria-hidden="true" />
    <span className={showLabel ? undefined : "sr-only"}>{label}</span>
  </span>;
}
