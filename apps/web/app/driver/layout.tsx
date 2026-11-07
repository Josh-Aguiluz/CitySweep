// Driver PWA (manuscript: responsive web app for collection drivers).
// Mobile-first: everything sits in a 420px column, like the driver frames in Figma (row 1, right side).
// TODO(team): protect — only role === "driver".
export default function DriverLayout({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ minHeight: "100vh", background: "var(--cs-bg)" }}>
      <div style={{ maxWidth: 420, margin: "0 auto", padding: 20 }}>{children}</div>
    </div>
  );
}
