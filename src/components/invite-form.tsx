"use client";

import { useState, useTransition } from "react";
import { createInvite } from "@/app/app/projects/actions";
import type { Role } from "@/lib/projects";

// Владелец создаёт одноразовую ссылку-приглашение на выбранную роль.
export function InviteForm({ projectId }: { projectId: string }) {
  const [role, setRole] = useState<Role>("editor");
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();

  function create() {
    start(async () => {
      const res = await createInvite(projectId, role);
      setUrl(res.url ?? null);
      setError(res.error ?? null);
      setCopied(false);
    });
  }

  async function copy() {
    if (!url) return;
    await navigator.clipboard.writeText(url);
    setCopied(true);
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-border p-0.5 text-sm" role="radiogroup" aria-label="Роль приглашённого">
          {(["editor", "viewer"] as Role[]).map((r) => (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={role === r}
              onClick={() => setRole(r)}
              className={`rounded-md px-3 py-1.5 font-medium ${role === r ? "bg-foreground text-background" : "text-muted hover:text-foreground"}`}
            >
              {r === "editor" ? "Редактор" : "Наблюдатель"}
            </button>
          ))}
        </div>
        <button type="button" onClick={create} disabled={pending} className="btn-primary">
          {pending ? "Создаём…" : "Создать приглашение"}
        </button>
      </div>
      {url && (
        <div className="flex flex-wrap gap-2">
          <input readOnly value={url} onFocus={(e) => e.target.select()} className="input min-w-0 flex-1 font-mono text-xs" />
          <button type="button" onClick={copy} className="btn-secondary">{copied ? "Скопировано ✓" : "Копировать"}</button>
        </div>
      )}
      {url && <p className="text-xs text-muted">Ссылка одноразовая и действует 7 дней. Отправьте её человеку в мессенджере.</p>}
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  );
}
