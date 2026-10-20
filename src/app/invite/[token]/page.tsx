import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SubmitButton } from "@/components/submit-button";
import { ROLE_NAMES, type Role } from "@/lib/projects";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { acceptInvite } from "./actions";

export const metadata: Metadata = { title: "Приглашение — Тираж", robots: { index: false, follow: false } };

const ROLE_HINTS: Record<Role, string> = {
  owner: "",
  editor: "сможете готовить, планировать и публиковать посты",
  viewer: "сможете смотреть посты, календарь и статистику",
};

export default function InvitePage({ params, searchParams }: PageProps<"/invite/[token]">) {
  return (
    <main className="flex flex-1 items-center px-4 py-16">
      <div className="mx-auto w-full max-w-sm">
        <Link href="/" className="text-2xl font-bold tracking-tight">Тираж</Link>
        <Suspense fallback={<p className="mt-8 text-sm text-muted">Загрузка…</p>}>
          <Invite params={params} searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function Invite({ params, searchParams }: Pick<PageProps<"/invite/[token]">, "params" | "searchParams">) {
  const supabase = await createClient();
  const { token } = await params;
  const { error } = await searchParams;
  const { data: claims } = await supabase.auth.getClaims();

  const { data: invite } = await createAdminClient()
    .from("project_invites")
    .select("role, used_by, expires_at, projects(name)")
    .eq("token", token)
    .maybeSingle();
  const valid = invite && !invite.used_by && new Date(invite.expires_at) > new Date();

  if (!valid || error) {
    return (
      <div className="mt-8 space-y-2">
        <h1 className="text-xl font-semibold">Приглашение недействительно</h1>
        <p className="text-sm text-muted">
          Им уже воспользовались, его отменили или прошло 7 дней. Попросите владельца проекта прислать новое.
        </p>
      </div>
    );
  }

  const projectName = (invite.projects as unknown as { name: string } | null)?.name ?? "проект";
  const role = invite.role as Role;
  const next = encodeURIComponent(`/invite/${token}`);

  return (
    <div className="mt-8 space-y-5">
      <div>
        <h1 className="text-xl font-semibold">Вас пригласили в «{projectName}»</h1>
        <p className="mt-1 text-sm text-muted">
          Роль: <span className="font-medium text-foreground">{ROLE_NAMES[role]}</span> — {ROLE_HINTS[role]}.
        </p>
      </div>
      {claims?.claims ? (
        <form action={acceptInvite}>
          <input type="hidden" name="token" value={token} />
          <SubmitButton pendingText="Присоединяемся…" className="btn-primary w-full">Присоединиться к проекту</SubmitButton>
          <p className="mt-3 text-xs text-muted">Вы вошли как {claims.claims.email as string}.</p>
        </form>
      ) : (
        <div className="space-y-3">
          <Link href={`/signup?next=${next}`} className="btn-primary w-full">Зарегистрироваться и присоединиться</Link>
          <Link href={`/login?next=${next}`} className="btn-secondary w-full">У меня есть аккаунт — войти</Link>
        </div>
      )}
    </div>
  );
}
