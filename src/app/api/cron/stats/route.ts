import { isCronRequest } from "@/lib/secret";
import { collectStats } from "@/lib/stats";
import { cleanupStorage } from "@/lib/storage-cleanup";
import { refreshExpiringTokens } from "@/lib/token-refresh";

// Обновление статистики постов. Вызывается по расписанию: локально — scripts/telegram-dev.mjs.
export async function POST(request: Request) {
  if (!isCronRequest(request)) {
    return new Response("forbidden", { status: 403 });
  }
  // Заодно продлеваем токены Instagram/Threads, которым больше 30 дней.
  const tokens = await refreshExpiringTokens();
  if (tokens.revoked.length) console.error("tokens revoked", tokens.revoked);
  // И чистим хранилище от старых и брошенных файлов.
  const cleanup = await cleanupStorage();
  if (cleanup.removed) console.log("storage cleanup", cleanup);
  const result = await collectStats();
  if (result.errors.length) console.error("stats errors", result.errors);
  return Response.json(result);
}
