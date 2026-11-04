import { isCronRequest } from "@/lib/secret";
import { collectStats } from "@/lib/stats";

// Обновление статистики постов. Вызывается по расписанию: локально — scripts/telegram-dev.mjs.
export async function POST(request: Request) {
  if (!isCronRequest(request)) {
    return new Response("forbidden", { status: 403 });
  }
  const result = await collectStats();
  if (result.errors.length) console.error("stats errors", result.errors);
  return Response.json(result);
}
