"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { switchProject } from "@/app/app/projects/actions";

// Выбор текущего проекта в шапке: своё меню в стиле сайта вместо системного <select>.
export function ProjectSwitcher({ projects, currentId }: { projects: { id: string; name: string; role: string }[]; currentId: string }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const rootRef = useRef<HTMLDivElement>(null);
  const current = projects.find((p) => p.id === currentId);

  // Закрываем по клику снаружи и по Escape.
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function choose(id: string) {
    setOpen(false);
    if (id === currentId) return;
    const data = new FormData();
    data.set("project", id);
    start(() => switchProject(data));
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex max-w-52 items-center gap-2 rounded-lg border border-border bg-background px-3 py-1.5 text-sm font-medium transition hover:border-foreground/30"
      >
        <span className="h-2 w-2 shrink-0 rounded-full bg-accent" aria-hidden />
        <span className="truncate">{pending ? "Переключаем…" : current?.name}</span>
        <svg viewBox="0 0 16 16" className={`h-3.5 w-3.5 shrink-0 text-muted transition ${open ? "rotate-180" : ""}`} aria-hidden>
          <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && (
        <div role="menu" className="absolute left-0 top-full z-20 mt-1.5 w-64 overflow-hidden rounded-xl border border-border bg-surface py-1 shadow-lg">
          <p className="px-3 pb-1 pt-1.5 text-xs font-medium uppercase tracking-wide text-muted">Проекты</p>
          {projects.map((p) => (
            <button
              key={p.id}
              type="button"
              role="menuitemradio"
              aria-checked={p.id === currentId}
              onClick={() => choose(p.id)}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-background"
            >
              <span className="w-4 shrink-0 text-accent">{p.id === currentId ? "✓" : ""}</span>
              <span className={`truncate ${p.id === currentId ? "font-semibold" : ""}`}>{p.name}</span>
              {p.role !== "owner" && (
                <span className="ml-auto shrink-0 text-xs text-muted">{p.role === "editor" ? "редактор" : "наблюдатель"}</span>
              )}
            </button>
          ))}
          <div className="my-1 border-t border-border" />
          <Link
            href="/app/projects"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 px-3 py-2 text-sm text-muted hover:bg-background hover:text-foreground"
          >
            <span className="w-4 shrink-0">＋</span>
            Новый проект и настройки
          </Link>
        </div>
      )}
    </div>
  );
}
