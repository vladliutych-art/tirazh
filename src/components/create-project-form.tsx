"use client";

import { useActionState } from "react";
import { createProject, type ProjectFormState } from "@/app/app/projects/actions";

export function CreateProjectForm() {
  const [state, action, pending] = useActionState<ProjectFormState, FormData>(createProject, undefined);
  return (
    <form action={action} className="mt-3 flex flex-wrap gap-2">
      <input name="name" required maxLength={80} placeholder="Например: Кофейня «Зерно»" className="input max-w-sm" />
      <button type="submit" disabled={pending} className="btn-primary">{pending ? "Создаём…" : "Создать"}</button>
      {state?.error && <p className="w-full text-sm text-danger">{state.error}</p>}
    </form>
  );
}
