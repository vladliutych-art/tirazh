import { Suspense } from "react";
import { setBlocked } from "@/app/admin/actions";
import { LocalTime } from "@/components/local-time";
import { SubmitButton } from "@/components/submit-button";
import { isAdminEmail, isBanned, listAllUsers, requireAdmin } from "@/lib/admin";
import { createAdminClient } from "@/lib/supabase/admin";

export default function AdminUsersPage({ searchParams }: PageProps<"/admin/users">) {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Пользователи</h1>
      <Suspense fallback={<div className="card h-64 animate-pulse" />}>
        <Users searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function countBy(rows: { user_id: string }[] | null) {
  const m = new Map<string, number>();
  for (const r of rows ?? []) m.set(r.user_id, (m.get(r.user_id) ?? 0) + 1);
  return m;
}

async function Users({ searchParams }: Pick<PageProps<"/admin/users">, "searchParams">) {
  const me = await requireAdmin();
  const q = String((await searchParams).q ?? "").trim().toLowerCase();
  const db = createAdminClient();
  const [all, { data: projects }, { data: accounts }, { data: posts }] = await Promise.all([
    listAllUsers(),
    db.from("projects").select("user_id"),
    db.from("social_accounts").select("user_id"),
    db.from("posts").select("user_id"),
  ]);
  const projectsBy = countBy(projects);
  const accountsBy = countBy(accounts);
  const postsBy = countBy(posts);

  const users = all
    .filter((u) => !q || (u.email ?? "").toLowerCase().includes(q))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  return (
    <div className="space-y-4">
      <form className="flex gap-2" action="/admin/users">
        <input name="q" defaultValue={q} placeholder="Поиск по почте" className="input max-w-sm" />
        <button type="submit" className="btn-secondary">Найти</button>
      </form>
      <p className="text-sm text-muted">
        {q ? `Найдено: ${users.length} из ${all.length}` : `Всего: ${all.length}`}
      </p>
      <div className="card overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-muted">
            <tr className="border-b border-border">
              <th className="p-3 font-medium">Почта</th>
              <th className="p-3 font-medium">Регистрация</th>
              <th className="p-3 font-medium">Последний вход</th>
              <th className="p-3 text-right font-medium">Проекты</th>
              <th className="p-3 text-right font-medium">Соцсети</th>
              <th className="p-3 text-right font-medium">Посты</th>
              <th className="p-3 font-medium">Статус</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => {
              const banned = isBanned(u);
              const protectedUser = u.id === me.userId || isAdminEmail(u.email);
              return (
                <tr key={u.id} className="border-b border-border last:border-0">
                  <td className="p-3">
                    {u.email ?? "—"}
                    {isAdminEmail(u.email) && <span className="ml-2 rounded-full bg-accent-soft px-2 py-0.5 text-xs">админ</span>}
                    {!u.email_confirmed_at && <span className="ml-2 text-xs text-muted">почта не подтверждена</span>}
                  </td>
                  <td className="whitespace-nowrap p-3 text-muted"><LocalTime iso={u.created_at} options={{ dateStyle: "medium" }} /></td>
                  <td className="whitespace-nowrap p-3 text-muted">{u.last_sign_in_at ? <LocalTime iso={u.last_sign_in_at} /> : "—"}</td>
                  <td className="p-3 text-right tabular-nums">{projectsBy.get(u.id) ?? 0}</td>
                  <td className="p-3 text-right tabular-nums">{accountsBy.get(u.id) ?? 0}</td>
                  <td className="p-3 text-right tabular-nums">{postsBy.get(u.id) ?? 0}</td>
                  <td className="whitespace-nowrap p-3">
                    {banned ? <span className="font-medium text-danger">Заблокирован</span> : <span className="text-success">Активен</span>}
                    {!protectedUser && (
                      <form action={setBlocked} className="mt-1">
                        <input type="hidden" name="user" value={u.id} />
                        <input type="hidden" name="block" value={banned ? "0" : "1"} />
                        <SubmitButton
                          className="text-xs text-muted underline hover:text-foreground"
                          pendingText="Сохраняем…"
                          confirmText={banned ? `Разблокировать ${u.email}?` : `Заблокировать ${u.email}? Войти он не сможет, запланированные посты не выйдут.`}
                        >
                          {banned ? "Разблокировать" : "Заблокировать"}
                        </SubmitButton>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
            {users.length === 0 && (
              <tr><td colSpan={7} className="p-6 text-center text-muted">Никого не нашли.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
