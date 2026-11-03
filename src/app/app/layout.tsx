import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { logout } from "@/app/auth/actions";
import { Logo } from "@/components/logo";
import { NavLinks, NavLinksView } from "@/components/nav-links";
import { ProjectSwitcher } from "@/components/project-switcher";
import { SubmitButton } from "@/components/submit-button";
import { isAdminEmail } from "@/lib/admin";
import { getProjects } from "@/lib/projects";
import { createClient } from "@/lib/supabase/server";

export default function AppLayout({ children }: LayoutProps<"/app">) {
  return (
    <div className="flex flex-1 flex-col">
      <header
        className="sticky top-0 z-30 border-b border-white/80"
        style={{ background: "rgba(242,241,237,0.72)", backdropFilter: "blur(16px) saturate(1.4)", WebkitBackdropFilter: "blur(16px) saturate(1.4)" }}
      >
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-5 gap-y-2 px-4 pt-3">
          <Link href="/app" className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
            <Logo />
            Тираж
          </Link>
          <Suspense>
            <CurrentProject />
          </Suspense>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <Suspense>
              <UserMenu />
            </Suspense>
          </div>
        </div>
        <div className="mx-auto w-full max-w-6xl px-2 pt-1">
          <Suspense fallback={<NavLinksView path="" />}>
            <NavLinks />
          </Suspense>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">{children}</main>
    </div>
  );
}

// Сессия читается на каждом запросе, поэтому этот кусок стримится отдельно.
async function UserMenu() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/login");
  const email = data.claims.email as string | undefined;
  return (
    <>
      <span className="hidden text-muted sm:inline">{email}</span>
      {isAdminEmail(email) && <Link href="/admin" className="font-medium text-accent hover:text-foreground">Админка</Link>}
      <Link href="/app/plan" className="text-muted hover:text-foreground">Тариф</Link>
      <form action={logout}>
        <SubmitButton pendingText="Выходим…" className="text-muted hover:text-foreground">Выйти</SubmitButton>
      </form>
    </>
  );
}

async function CurrentProject() {
  const { current, projects } = await getProjects();
  return <ProjectSwitcher key={current.id} projects={projects} currentId={current.id} />;
}
