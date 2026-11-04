"use client";

import { useActionState } from "react";
import { refreshStats, type RefreshState } from "@/app/app/analytics/actions";
import { SubmitButton } from "@/components/submit-button";

// Кнопка «Обновить сейчас» с подсказкой, если обновлять ещё рано.
export function RefreshStatsButton() {
  const [state, action] = useActionState<RefreshState>(refreshStats, undefined);
  return (
    <form action={action} className="ml-auto flex items-center gap-3">
      {state?.error && <span className="text-xs text-muted">{state.error}</span>}
      <SubmitButton pendingText="Обновляем…" className="btn-secondary">Обновить сейчас</SubmitButton>
    </form>
  );
}
