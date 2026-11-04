import { Suspense } from "react";
import { CreateProjectForm } from "@/components/create-project-form";
import { InviteForm } from "@/components/invite-form";
import { LocalTime } from "@/components/local-time";
import { ReviewLink } from "@/components/review-link";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { getProjects, ROLE_NAMES, type Project, type Role } from "@/lib/projects";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  changeRole,
  deleteProject,
  leaveProject,
  removeMember,
  renameProject,
  revokeInvite,
  setApproval,
} from "./actions";

export const metadata = { title: "Проекты — Тираж" };

export default function ProjectsPage() {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Проекты</h1>
        <p className="mt-1 text-sm text-muted">
          Проект — это клиент или бренд: свои каналы, посты, календарь и команда. Переключаются в шапке сайта.
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-muted">Загрузка…</p>}>
        <ProjectsContent />
      </Suspense>
    </div>
  );
}

type Member = { user_id: string; role: Role; email: string };
type Invite = { token: string; project_id: string; role: Role; expires_at: string };

async function ProjectsContent() {
  const { current, projects, userId } = await getProjects();
  const supabase = await createClient();
  const ids = projects.map((p) => p.id);
  const [{ data: accounts }, { data: memberRows }] = await Promise.all([
    supabase.from("social_accounts").select("project_id").in("project_id", ids),
    supabase.from("project_members").select("project_id, user_id, role").in("project_id", ids),
  ]);

  // Email участников и активные приглашения — только сервер (секретный ключ).
  const db = createAdminClient();
  const userIds = [...new Set((memberRows ?? []).map((m) => m.user_id))];
  const emails = new Map<string, string>();
  await Promise.all(
    userIds.map(async (id) => {
      const { data } = await db.auth.admin.getUserById(id);
      emails.set(id, data.user?.email ?? "без email");
    }),
  );
  const ownedIds = projects.filter((p) => p.role === "owner").map((p) => p.id);
  const { data: inviteRows } = ownedIds.length
    ? await db
        .from("project_invites")
        .select("token, project_id, role, expires_at")
        .in("project_id", ownedIds)
        .is("used_by", null)
        .gt("expires_at", new Date().toISOString())
    : { data: [] };

  const membersOf = (pid: string): Member[] =>
    (memberRows ?? [])
      .filter((m) => m.project_id === pid)
      .map((m) => ({ user_id: m.user_id, role: m.role as Role, email: emails.get(m.user_id) ?? "" }))
      .sort((a, b) => Number(b.role === "owner") - Number(a.role === "owner"));
  const ownedCount = ownedIds.length;

  return (
    <div className="space-y-6">
      {projects.map((p) => (
        <ProjectCard
          key={p.id}
          project={p}
          isCurrent={p.id === current.id}
          channels={(accounts ?? []).filter((a) => a.project_id === p.id).length}
          members={membersOf(p.id)}
          invites={((inviteRows ?? []) as Invite[]).filter((i) => i.project_id === p.id)}
          userId={userId}
          canDelete={ownedCount > 1}
        />
      ))}

      <section className="card p-5">
        <h2 className="font-semibold">Новый проект</h2>
        <CreateProjectForm />
      </section>
    </div>
  );
}

function ProjectCard({
  project: p,
  isCurrent,
  channels,
  members,
  invites,
  userId,
  canDelete,
}: {
  project: Project;
  isCurrent: boolean;
  channels: number;
  members: Member[];
  invites: Invite[];
  userId: string;
  canDelete: boolean;
}) {
  const owner = p.role === "owner";
  return (
    <section className={`card space-y-5 p-5 ${isCurrent ? "border-accent" : ""}`}>
      <div className="flex flex-wrap items-center gap-3">
        {owner ? (
          <ActionForm action={renameProject} className="flex min-w-0 flex-1 flex-wrap gap-2">
            <input type="hidden" name="id" value={p.id} />
            <input name="name" defaultValue={p.name} maxLength={80} aria-label="Название проекта" className="input max-w-sm font-semibold" />
            <SubmitButton pendingText="…" className="btn-secondary">Переименовать</SubmitButton>
          </ActionForm>
        ) : (
          <h2 className="min-w-0 flex-1 truncate text-lg font-semibold">{p.name}</h2>
        )}
        <span className="text-sm text-muted">Каналов: {channels}</span>
        <span className="rounded-full border border-border px-2 py-0.5 text-xs">{ROLE_NAMES[p.role]}</span>
        {isCurrent && <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium">текущий</span>}
      </div>

      {/* Согласование */}
      <div className="space-y-3 border-t border-border pt-4">
        {owner ? (
          <ActionForm action={setApproval} className="flex flex-wrap items-center gap-3">
            <input type="hidden" name="id" value={p.id} />
            <input type="hidden" name="on" value={p.approval_required ? "0" : "1"} />
            <span className="text-sm font-medium">Согласование с клиентом:</span>
            <span className={`text-sm ${p.approval_required ? "text-success" : "text-muted"}`}>{p.approval_required ? "включено" : "выключено"}</span>
            <SubmitButton pendingText="…" className="btn-secondary">{p.approval_required ? "Выключить" : "Включить"}</SubmitButton>
          </ActionForm>
        ) : (
          <p className="text-sm">
            <span className="font-medium">Согласование с клиентом:</span>{" "}
            <span className={p.approval_required ? "text-success" : "text-muted"}>{p.approval_required ? "включено" : "выключено"}</span>
          </p>
        )}
        {owner && p.approval_required && (
          <>
            <p className="text-sm text-muted">Запланированные посты не выйдут, пока клиент их не одобрит. Отправьте клиенту ссылку — регистрация ему не нужна.</p>
            <ReviewLink projectId={p.id} />
          </>
        )}
      </div>

      {/* Команда */}
      <div className="space-y-3 border-t border-border pt-4">
        <h3 className="text-sm font-semibold">Команда</h3>
        <ul className="divide-y divide-border rounded-lg border border-border">
          {members.map((m) => (
            <li key={m.user_id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate">
                {m.email}
                {m.user_id === userId && <span className="text-muted"> (вы)</span>}
              </span>
              {owner && m.role !== "owner" ? (
                <>
                  <form action={changeRole} className="flex gap-1">
                    <input type="hidden" name="project_id" value={p.id} />
                    <input type="hidden" name="user_id" value={m.user_id} />
                    {(["editor", "viewer"] as Role[]).map((r) => (
                      <button
                        key={r}
                        type="submit"
                        name="role"
                        value={r}
                        className={`rounded-md border px-2 py-0.5 text-xs ${m.role === r ? "border-accent bg-accent-soft font-medium" : "border-border text-muted hover:text-foreground"}`}
                      >
                        {ROLE_NAMES[r]}
                      </button>
                    ))}
                  </form>
                  <form action={removeMember}>
                    <input type="hidden" name="project_id" value={p.id} />
                    <input type="hidden" name="user_id" value={m.user_id} />
                    <SubmitButton pendingText="…" className="text-xs text-muted hover:text-danger" confirmText={`Убрать ${m.email} из проекта?`}>
                      Убрать
                    </SubmitButton>
                  </form>
                </>
              ) : (
                <span className="text-xs text-muted">{ROLE_NAMES[m.role]}</span>
              )}
            </li>
          ))}
        </ul>

        {owner && invites.length > 0 && (
          <div className="space-y-1">
            <p className="text-xs font-medium text-muted">Ждут ответа:</p>
            {invites.map((i) => (
              <form key={i.token} action={revokeInvite} className="flex items-center gap-2 text-xs text-muted">
                <input type="hidden" name="project_id" value={p.id} />
                <input type="hidden" name="token" value={i.token} />
                <span>
                  Приглашение · {ROLE_NAMES[i.role]} · до <LocalTime iso={i.expires_at} options={{ day: "numeric", month: "short" }} />
                </span>
                <SubmitButton pendingText="…" className="hover:text-danger">отменить</SubmitButton>
              </form>
            ))}
          </div>
        )}

        {owner ? (
          <InviteForm projectId={p.id} />
        ) : (
          <form action={leaveProject}>
            <input type="hidden" name="project_id" value={p.id} />
            <SubmitButton pendingText="…" className="text-sm text-muted hover:text-danger" confirmText={`Выйти из проекта «${p.name}»?`}>
              Выйти из проекта
            </SubmitButton>
          </form>
        )}
      </div>

      {owner && canDelete && (
        <ActionForm action={deleteProject} className="flex flex-wrap gap-2 border-t border-border pt-4">
          <input type="hidden" name="id" value={p.id} />
          <SubmitButton
            pendingText="Удаляем…"
            className="text-sm text-muted hover:text-danger"
            confirmText={`Удалить проект «${p.name}»? Его каналы, посты и файлы удалятся без возможности восстановления.`}
          >
            Удалить проект вместе с его каналами и постами
          </SubmitButton>
        </ActionForm>
      )}
    </section>
  );
}
