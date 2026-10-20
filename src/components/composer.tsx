"use client";

import { useActionState, useState } from "react";
import { createAndPublish, type ComposeState } from "@/app/app/actions";

type Account = { id: string; title: string; platform: string };

const LIMIT = 4096;

export function Composer({ accounts }: { accounts: Account[] }) {
  const [text, setText] = useState("");
  const [state, action, pending] = useActionState<ComposeState, FormData>(async (prev, formData) => {
    const result = await createAndPublish(prev, formData);
    if (result?.ok) setText("");
    return result;
  }, undefined);

  return (
    <form action={action} className="card space-y-4 p-5">
      <textarea
        name="text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={6}
        placeholder="Что публикуем?"
        className="input resize-y text-base"
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {accounts.map((a) => (
          <label key={a.id} className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="accounts" value={a.id} defaultChecked className="accent-[var(--accent)]" />
            {a.title}
          </label>
        ))}
        <span className={`ml-auto text-xs ${text.length > LIMIT ? "text-danger" : "text-muted"}`}>
          {text.length} / {LIMIT}
        </span>
      </div>
      {state?.error && <p className="text-sm text-danger">{state.error}</p>}
      {state?.ok && <p className="text-sm text-success">Готово! Результат по каждой соцсети — ниже.</p>}
      <button type="submit" disabled={pending} className="btn-primary">
        {pending ? "Публикуем…" : "Опубликовать сейчас"}
      </button>
    </form>
  );
}
