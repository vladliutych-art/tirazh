"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/app", label: "Публикации" },
  { href: "/app/calendar", label: "Календарь" },
  { href: "/app/studio", label: "Видеостудия" },
  { href: "/app/analytics", label: "Аналитика" },
  { href: "/app/accounts", label: "Аккаунты" },
  { href: "/app/projects", label: "Проекты" },
];

// Меню кабинета: активный раздел подсвечен неоновой чертой снизу.
export function NavLinks() {
  return <NavLinksView path={usePathname()} />;
}

// Без подсветки (path="") — заглушка, пока адрес страницы ещё неизвестен.
export function NavLinksView({ path }: { path: string }) {
  const isActive = (href: string) => (href === "/app" ? path === "/app" || path.startsWith("/app/posts") : path.startsWith(href));
  return (
    <nav className="no-scrollbar flex gap-1 overflow-x-auto pb-1.5 text-sm font-medium">
      {LINKS.map((l) => {
        const active = isActive(l.href);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={`relative whitespace-nowrap rounded-lg px-3 py-2 transition ${active ? "text-foreground" : "text-muted hover:bg-white/60 hover:text-foreground"}`}
          >
            {l.label}
            {active && (
              <span
                className="absolute inset-x-3 bottom-0 h-[3px] rounded-full"
                style={{ background: "linear-gradient(90deg, var(--accent), var(--accent-2))", boxShadow: "0 0 10px rgba(255,90,31,0.9)" }}
              />
            )}
          </Link>
        );
      })}
    </nav>
  );
}
