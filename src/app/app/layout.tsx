import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { logout } from "@/app/auth/actions";
import { SubmitButton } from "@/components/submit-button";
import { createClient } from "@/lib/supabase/server";

export default function AppLayout({ children }: LayoutProps<"/app">) {
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link href="/app" className="text-lg font-bold tracking-tight">Тираж</Link>
          <nav className="flex gap-4 text-sm font-medium">
            <Link href="/app" className="hover:text-accent">Публикации</Link>
            <Link href="/app/calendar" className="hover:text-accent">Календарь</Link>
            <Link href="/app/studio" className="hover:text-accent">Видеостудия</Link>
            <Link href="/app/accounts" className="hover:text-accent">Аккаунты</Link>
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <Suspense>
              <UserMenu />
            </Suspense>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">{children}</main>
    </div>
  );
}

// Сессия читается на каждом запросе, поэтому этот кусок стримится отдельно.
async function UserMenu() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/login");
  return (
    <>
      <span className="hidden text-muted sm:inline">{data.claims.email as string | undefined}</span>
      <form action={logout}>
        <SubmitButton pendingText="Выходим…" className="text-muted hover:text-foreground">Выйти</SubmitButton>
      </form>
    </>
  );
}
