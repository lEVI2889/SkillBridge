export default function Notice({ children, tone = "error" }) {
  if (!children) return null;
  const styles = tone === "success"
    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
    : "border-rose-200 bg-rose-50 text-rose-800";
  return <div role="status" className={`rounded-xl border px-4 py-3 text-sm ${styles}`}>{children}</div>;
}
