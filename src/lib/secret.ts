import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

// Сравнивает присланный секрет с ожидаемым за постоянное время.
// Если секрет на сервере не задан — не пускаем никого (иначе «undefined» совпал бы с пустым заголовком).
export function secretMatches(received: string | null, expected: string | undefined) {
  if (!expected || !received) return false;
  const a = createHash("sha256").update(received).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

// Для вызовов по расписанию: заголовок «Authorization: Bearer <CRON_SECRET>».
export function isCronRequest(request: Request) {
  const header = request.headers.get("authorization");
  return secretMatches(header?.startsWith("Bearer ") ? header.slice(7) : null, process.env.CRON_SECRET);
}
