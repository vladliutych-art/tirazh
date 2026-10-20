import "server-only";
import { createClient } from "@supabase/supabase-js";
import { fetchWithTimeout } from "./fetch";

// Клиент с секретным ключом: обходит RLS. Только для серверного кода
// (вебхуки, публикация), никогда не импортировать в клиентские компоненты.
export function createAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SECRET_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: fetchWithTimeout } },
  );
}
