export function pagePolicy(href) {
  try {
    const u = new URL(href);
    if (u.username || u.password) return null;
    if (u.protocol === 'https:') return {};
  } catch {}
  return null;
}
