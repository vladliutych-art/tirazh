"use client";

import { siInstagram, siTelegram, siThreads, siVk } from "simple-icons";

type Account = { id: string; title: string; platform: string; meta_blocked_at?: string | null };

const BRANDS: Record<string, { name: string; hex: string; path: string }> = {
  telegram: { name: "Telegram", hex: siTelegram.hex, path: siTelegram.path },
  vk: { name: "VK", hex: siVk.hex, path: siVk.path },
  instagram: { name: "Instagram", hex: siInstagram.hex, path: siInstagram.path },
  threads: { name: "Threads", hex: siThreads.hex, path: siThreads.path },
};

// Выбор соцсетей для поста: плашки с иконкой. Внутри — настоящие чекбоксы name="accounts".
export function AccountPicker({
  accounts,
  value,
  onChange,
}: {
  accounts: Account[];
  value: Set<string>;
  onChange: (next: Set<string>) => void;
}) {
  const allOn = accounts.every((a) => value.has(a.id));

  function toggle(id: string) {
    const next = new Set(value);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(next);
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {accounts.map((a) => {
        const brand = BRANDS[a.platform];
        const on = value.has(a.id);
        return (
          <label
            key={a.id}
            title={a.meta_blocked_at ? `${brand?.name ?? a.platform}: Meta сейчас блокирует доступ` : brand?.name ?? a.platform}
            className={`flex max-w-full cursor-pointer select-none items-center gap-2 rounded-xl border py-1.5 pl-2 pr-3 text-sm font-medium transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/40 ${
              on ? "border-accent bg-accent-soft text-foreground" : "border-border bg-white/70 text-muted hover:border-foreground/25 hover:text-foreground"
            }`}
          >
            <input type="checkbox" name="accounts" value={a.id} checked={on} onChange={() => toggle(a.id)} className="sr-only" />
            <span
              aria-hidden
              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border transition ${on ? "border-accent bg-accent text-white" : "border-foreground/25 bg-white"}`}
            >
              {on && (
                <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3.5 8.5l3 3 6-7" />
                </svg>
              )}
            </span>
            {brand && (
              <svg viewBox="0 0 24 24" aria-hidden className="h-4 w-4 shrink-0 transition" style={{ fill: on ? `#${brand.hex}` : "currentColor" }}>
                <path d={brand.path} />
              </svg>
            )}
            <span className="truncate">{a.title}</span>
            {a.meta_blocked_at && <span aria-label="Meta блокирует доступ" className="text-accent">⚠</span>}
            <span className="sr-only">({brand?.name ?? a.platform})</span>
          </label>
        );
      })}
      {accounts.length > 1 && (
        <button
          type="button"
          onClick={() => onChange(allOn ? new Set() : new Set(accounts.map((a) => a.id)))}
          className="px-1 text-xs font-medium text-muted underline-offset-2 hover:text-foreground hover:underline"
        >
          {allOn ? "Снять все" : "Выбрать все"}
        </button>
      )}
    </div>
  );
}
