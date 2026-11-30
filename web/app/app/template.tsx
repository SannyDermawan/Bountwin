/** Re-mounts on every navigation inside the app, so each page eases in instead of snapping. */
export default function AppTemplate({ children }: { children: React.ReactNode }) {
  return <div className="app-enter">{children}</div>;
}
