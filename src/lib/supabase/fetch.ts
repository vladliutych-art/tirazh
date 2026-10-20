// fetch для Supabase с ограничением по времени: зависший запрос не держит страницу
// десятки секунд. Лимит — только на ожидание ответа сервера; скачивание тела
// (например, видео из хранилища) не ограничиваем. Чтение (GET/HEAD) повторяем один раз.

const TIMEOUT_MS = 8000;

export const fetchWithTimeout: typeof fetch = async (input, init) => {
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  const retries = method === "GET" || method === "HEAD" ? 1 : 0;

  for (let attempt = 0; ; attempt++) {
    const controller = new AbortController();
    const onOuterAbort = () => controller.abort(init?.signal?.reason);
    init?.signal?.addEventListener("abort", onOuterAbort, { once: true });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort(new Error("Supabase не ответил вовремя"));
    }, TIMEOUT_MS);

    try {
      return await fetch(input, { ...init, signal: controller.signal });
    } catch (err) {
      if (!timedOut || attempt >= retries) throw err;
    } finally {
      clearTimeout(timer);
      init?.signal?.removeEventListener("abort", onOuterAbort);
    }
  }
};
