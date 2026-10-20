import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { fetchWithTimeout } from "./fetch";

// Клиент для серверных компонентов, server actions и route handlers.
// Работает от имени вошедшего пользователя, поэтому подчиняется RLS.
export async function createClient() {
  // Данные пользователя всегда считаются на запросе, а не при пререндере.
  await connection();
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      global: { fetch: fetchWithTimeout },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // Вызов из серверного компонента: cookies обновит proxy.
          }
        },
      },
    },
  );
}

// Возвращает id вошедшего пользователя или null.
export async function getUserId(): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return (data?.claims?.sub as string | undefined) ?? null;
}
