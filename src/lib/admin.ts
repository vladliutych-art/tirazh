import "server-only";
import type { User } from "@supabase/supabase-js";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Админы сервиса — почты из ADMIN_EMAILS (через запятую).
export function isAdminEmail(email: string | undefined | null) {
  if (!email) return false;
  const list = (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return list.includes(email.toLowerCase());
}

// Пускает только админа; остальным — «страница не найдена», чтобы раздел не светился.
export async function requireAdmin() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const email = data?.claims?.email as string | undefined;
  if (!data?.claims || !isAdminEmail(email)) notFound();
  return { userId: data.claims.sub as string, email: email! };
}

// Все пользователи из Supabase Auth (постранично, по 1000).
export async function listAllUsers(): Promise<User[]> {
  const db = createAdminClient();
  const users: User[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    users.push(...data.users);
    if (data.users.length < 1000) return users;
  }
}

export function isBanned(user: Pick<User, "banned_until">) {
  return !!user.banned_until && new Date(user.banned_until) > new Date();
}

// Id заблокированных из списка — для рассылки запланированных постов.
export async function bannedUserIds(ids: string[]) {
  const db = createAdminClient();
  const banned = new Set<string>();
  for (const id of new Set(ids)) {
    const { data } = await db.auth.admin.getUserById(id);
    if (data.user && isBanned(data.user)) banned.add(id);
  }
  return banned;
}
