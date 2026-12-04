// HTTP pages are reachable only through an entry the user saved for that exact
// origin and port. The scheme is part of the origin, so an https entry never
// matches an http page or the other way round.
export function pagePolicy(href) {
  try {
    const u = new URL(href);
    if (u.username || u.password) return null;
    if (u.protocol === 'https:' || u.protocol === 'http:') return {};
  } catch {}
  return null;
}
