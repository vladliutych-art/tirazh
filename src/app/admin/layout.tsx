import Link from "next/link";
import { Suspense } from "react";
import { AdminNav } from "@/components/admin-nav";
import { Logo } from "@/components/logo";
import { requireAdmin } from "@/lib/admin";

export const metadata = { title: "Админка — Тираж", robots: { index: false } };
// Шапка зависит от проверки админа — мгновенную навигацию здесь не проверяем.
export const instant = false;

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-muted">Загрузка…</p>}>
      <AdminShell>{children}</AdminShell>
    </Suspense>
  );
}

// Шапку и содержимое показываем только после проверки, что это админ.
async function AdminShell({ children }: { children: React.ReactNode }) {
  const { email } = await requireAdmin();
  return (
    <div className="flex flex-1 flex-col">
      <header
        className="sticky top-0 z-30 border-b border-white/80"
        style={{ background: "rgba(242,241,237,0.72)", backdropFilter: "blur(16px) saturate(1.4)", WebkitBackdropFilter: "blur(16px) saturate(1.4)" }}
      >
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-5 gap-y-2 px-4 pt-3">
          <Link href="/admin" className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
            <Logo />
            Тираж · админка
          </Link>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="hidden text-muted sm:inline">{email}</span>
            <Link href="/app" className="text-muted hover:text-foreground">← В кабинет</Link>
          </div>
        </div>
        <div className="mx-auto w-full max-w-6xl px-2 pt-1">
          <AdminNav />
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">{children}</main>
    </div>
  );
}
