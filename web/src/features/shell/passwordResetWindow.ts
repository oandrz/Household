// isPasswordResetOpen is the one reading of `passwordResetUntil`. The server
// sends the time on every /auth/me and does not clear it once it passes, so
// null and a time in the past both mean closed. A value that does not parse
// is closed too: fail closed on what the browser did not construct. The server
// still enforces the real rule; this only decides what to show.
//
// Its own file, not the banner's: the settings form shares it, and a
// component file may export only components.
export function isPasswordResetOpen(until: string | null, now: Date): boolean {
  if (until === null) return false;
  const deadline = new Date(until).getTime();
  return Number.isFinite(deadline) && deadline > now.getTime();
}
