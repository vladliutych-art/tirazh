"use client";

import { useRef } from "react";

// Поле текста с кнопками разметки: оборачивают выделение в **…**, *…*, ~~…~~, ||…|| или [текст](ссылка).

const TOOLS = [
  { label: "Ж", title: "Жирный", before: "**", after: "**", className: "font-bold" },
  { label: "К", title: "Курсив", before: "*", after: "*", className: "italic" },
  { label: "З", title: "Зачёркнутый", before: "~~", after: "~~", className: "line-through" },
  { label: "▒", title: "Спойлер (только Telegram)", before: "||", after: "||", className: "" },
] as const;

type Props = {
  value: string;
  onChange: (value: string) => void;
  name?: string;
  rows?: number;
  placeholder?: string;
};

export function RichTextarea({ value, onChange, name, rows = 6, placeholder }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);

  function wrap(before: string, after: string, fallback: string) {
    const el = ref.current;
    if (!el) return;
    const { selectionStart: start, selectionEnd: end } = el;
    const selected = value.slice(start, end) || fallback;
    const next = value.slice(0, start) + before + selected + after + value.slice(end);
    onChange(next);
    // Возвращаем выделение на обёрнутый текст.
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + before.length, start + before.length + selected.length);
    });
  }

  function link() {
    const url = prompt("Адрес ссылки", "https://");
    if (!url || url === "https://") return;
    wrap("[", `](${url.trim()})`, "текст ссылки");
  }

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-surface focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/20">
      <div className="flex gap-1 border-b border-border px-2 py-1">
        {TOOLS.map((t) => (
          <button
            key={t.title}
            type="button"
            title={t.title}
            aria-label={t.title}
            onClick={() => wrap(t.before, t.after, t.title.toLowerCase())}
            className={`h-7 min-w-7 rounded px-1.5 text-sm text-muted hover:bg-background hover:text-foreground ${t.className}`}
          >
            {t.label}
          </button>
        ))}
        <button
          type="button"
          title="Ссылка"
          aria-label="Ссылка"
          onClick={link}
          className="h-7 rounded px-1.5 text-sm text-muted hover:bg-background hover:text-foreground"
        >
          🔗
        </button>
      </div>
      <textarea
        ref={ref}
        name={name}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={rows}
        placeholder={placeholder}
        className="block w-full resize-y bg-transparent px-3 py-2 text-base outline-none"
      />
    </div>
  );
}
