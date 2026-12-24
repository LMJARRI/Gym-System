export function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex h-full min-w-0 flex-col gap-1 rounded-2xl border bg-card p-4">
      <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{label}</span>
      <span className="break-words font-mono text-xl font-bold tabular-nums">{value}</span>
    </div>
  )
}
