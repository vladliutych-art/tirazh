"use client";

import { useState, useTransition } from "react";
import { getReviewLink, regenerateReviewLink } from "@/app/app/projects/actions";

// Ссылка для клиента: показываем по запросу, копируем, перевыпускаем.
export function ReviewLink({ projectId }: { projectId: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();

  function show() {
    start(async () => setUrl(await getReviewLink(projectId)));
  }

  function regenerate() {
    if (!confirm("Старая ссылка перестанет работать. Создать новую?")) return;
    start(async () => {
      setUrl(await regenerateReviewLink(projectId));
      setCopied(false);
    });
  }

  async function copy() {
    if (!url) return;
    await navigator.clipboard.writeText(url);
    setCopied(true);
  }

  if (!url) {
    return (
      <button type="button" onClick={show} disabled={pending} className="btn-secondary">
        {pending ? "Получаем…" : "Показать ссылку для клиента"}
      </button>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <input readOnly value={url} onFocus={(e) => e.target.select()} className="input min-w-0 flex-1 font-mono text-xs" />
        <button type="button" onClick={copy} className="btn-primary">{copied ? "Скопировано ✓" : "Копировать"}</button>
      </div>
      <button type="button" onClick={regenerate} disabled={pending} className="text-xs text-muted hover:text-danger">
        Перевыпустить ссылку (старая перестанет работать)
      </button>
    </div>
  );
}
