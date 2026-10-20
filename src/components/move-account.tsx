"use client";

import { useRef } from "react";
import { moveAccount } from "@/app/app/accounts/actions";

// Перенос канала в другой проект: выбор сразу сохраняется.
export function MoveAccount({ accountId, projects, currentId }: { accountId: string; projects: { id: string; name: string }[]; currentId: string }) {
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <form ref={formRef} action={moveAccount}>
      <input type="hidden" name="id" value={accountId} />
      <select
        name="project_id"
        defaultValue={currentId}
        onChange={() => formRef.current?.requestSubmit()}
        aria-label="Перенести в проект"
        className="max-w-40 rounded-lg border border-border bg-surface px-2 py-1 text-xs text-muted"
      >
        {projects.map((p) => (
          <option key={p.id} value={p.id}>{p.id === currentId ? `Проект: ${p.name}` : `→ ${p.name}`}</option>
        ))}
      </select>
    </form>
  );
}
