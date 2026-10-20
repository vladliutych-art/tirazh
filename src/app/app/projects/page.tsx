import { Suspense } from "react";
import { CreateProjectForm } from "@/components/create-project-form";
import { ReviewLink } from "@/components/review-link";
import { SubmitButton } from "@/components/submit-button";
import { getProjects } from "@/lib/projects";
import { createClient } from "@/lib/supabase/server";
import { deleteProject, renameProject, setApproval } from "./actions";

export const metadata = { title: "Проекты — Тираж" };

export default function ProjectsPage() {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Проекты</h1>
        <p className="mt-1 text-sm text-muted">
          Проект — это клиент или бренд: свои каналы, посты и календарь. Переключаются в шапке сайта.
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-muted">Загрузка…</p>}>
        <ProjectsContent />
      </Suspense>
    </div>
  );
}

async function ProjectsContent() {
  const { current, projects } = await getProjects();
  const supabase = await createClient();
  const { data: accounts } = await supabase.from("social_accounts").select("project_id");
  const count = (id: string) => (accounts ?? []).filter((a) => a.project_id === id).length;

  return (
    <div className="space-y-6">
      {projects.map((p) => (
        <section key={p.id} className={`card space-y-5 p-5 ${p.id === current.id ? "border-accent" : ""}`}>
          <div className="flex flex-wrap items-center gap-3">
            <form action={renameProject} className="flex min-w-0 flex-1 gap-2">
              <input type="hidden" name="id" value={p.id} />
              <input name="name" defaultValue={p.name} maxLength={80} aria-label="Название проекта" className="input max-w-sm font-semibold" />
              <SubmitButton pendingText="…" className="btn-secondary">Переименовать</SubmitButton>
            </form>
            <span className="text-sm text-muted">Каналов: {count(p.id)}</span>
            {p.id === current.id && <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium">текущий</span>}
          </div>

          <div className="space-y-3 border-t border-border pt-4">
            <form action={setApproval} className="flex flex-wrap items-center gap-3">
              <input type="hidden" name="id" value={p.id} />
              <input type="hidden" name="on" value={p.approval_required ? "0" : "1"} />
              <span className="text-sm font-medium">Согласование с клиентом:</span>
              <span className={`text-sm ${p.approval_required ? "text-success" : "text-muted"}`}>
                {p.approval_required ? "включено" : "выключено"}
              </span>
              <SubmitButton pendingText="…" className="btn-secondary">{p.approval_required ? "Выключить" : "Включить"}</SubmitButton>
            </form>
            {p.approval_required ? (
              <>
                <p className="text-sm text-muted">
                  Запланированные посты не выйдут, пока клиент их не одобрит. Отправьте клиенту ссылку — регистрация ему не нужна.
                </p>
                <ReviewLink projectId={p.id} />
              </>
            ) : (
              <p className="text-sm text-muted">Посты публикуются без участия клиента.</p>
            )}
          </div>

          {projects.length > 1 && (
            <form action={deleteProject} className="border-t border-border pt-4">
              <input type="hidden" name="id" value={p.id} />
              <SubmitButton
                pendingText="Удаляем…"
                className="text-sm text-muted hover:text-danger"
                confirmText={`Удалить проект «${p.name}»? Его каналы, посты и файлы удалятся без возможности восстановления.`}
              >
                Удалить проект вместе с его каналами и постами
              </SubmitButton>
            </form>
          )}
        </section>
      ))}

      <section className="card p-5">
        <h2 className="font-semibold">Новый проект</h2>
        <CreateProjectForm />
      </section>
    </div>
  );
}
