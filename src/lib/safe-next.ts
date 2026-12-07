// Куда вернуть после входа: только внутренние пути сайта.
// Простая проверка «начинается с /» пропускает `/\evil.com` — браузер читает его как `//evil.com`.
export function safeNextPath(next: string | null | undefined, fallback = "/app") {
  if (!next || !next.startsWith("/")) return fallback;
  const base = "http://local";
  const url = new URL(next, base);
  return url.origin === base ? url.pathname + url.search + url.hash : fallback;
}
