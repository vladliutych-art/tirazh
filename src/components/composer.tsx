"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { createAndPublish, type ComposeState } from "@/app/app/actions";
import { MediaPicker, type PickedMedia } from "@/components/media-picker";
import { CAPTION_LIMIT, TEXT_LIMIT } from "@/lib/media";

type Account = { id: string; title: string; platform: string };

export function Composer({
  accounts,
  userId,
  initialMedia = [],
  initialText = "",
  historyOnPage = true,
}: {
  accounts: Account[];
  userId: string;
  initialMedia?: PickedMedia[];
  initialText?: string;
  /** false — на странице нет истории, показываем ссылку на «Публикации». */
  historyOnPage?: boolean;
}) {
  const [text, setText] = useState(initialText);
  const [media, setMedia] = useState<PickedMedia[]>(initialMedia);
  const [scheduled, setScheduled] = useState(false);
  const [when, setWhen] = useState("");
  const [state, action, pending] = useActionState<ComposeState, FormData>(async (prev, formData) => {
    const result = await createAndPublish(prev, formData);
    if (result?.ok) {
      setText("");
      setScheduled(false);
      setMedia((old) => {
        old.forEach((m) => URL.revokeObjectURL(m.previewUrl));
        return [];
      });
    }
    return result;
  }, undefined);

  const uploading = media.some((m) => m.status === "uploading");
  const hasErrors = media.some((m) => m.status === "error");
  const ready = media.filter((m) => m.status === "ready" && m.item).map((m) => m.item!);
  const limit = media.length ? CAPTION_LIMIT : TEXT_LIMIT;
  // datetime-local даёт местное время без пояса — переводим в UTC здесь, в браузере.
  const scheduledIso = scheduled && when ? new Date(when).toISOString() : "";

  function toggleSchedule(on: boolean) {
    setScheduled(on);
    if (on && !when) setWhen(toLocalInput(inAnHour()));
  }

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
      <input type="hidden" name="media" value={JSON.stringify(ready)} />
      <input type="hidden" name="scheduled_at" value={scheduledIso} />
      <MediaPicker userId={userId} value={media} onChange={setMedia} />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {accounts.map((a) => (
          <label key={a.id} className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="accounts" value={a.id} defaultChecked className="accent-[var(--accent)]" />
            {a.title}
          </label>
        ))}
        <span className={`ml-auto text-xs ${text.length > TEXT_LIMIT ? "text-danger" : "text-muted"}`}>
          {text.length} / {limit}
        </span>
      </div>
      {media.length > 0 && text.length > CAPTION_LIMIT && (
        <p className="text-xs text-muted">
          Подпись к медиа в Telegram — до {CAPTION_LIMIT} символов, поэтому текст уйдёт отдельным сообщением сразу после фото.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-lg border border-border p-0.5 text-sm" role="radiogroup" aria-label="Когда публиковать">
          {[
            { on: false, label: "Сейчас" },
            { on: true, label: "Запланировать" },
          ].map((opt) => (
            <button
              key={opt.label}
              type="button"
              role="radio"
              aria-checked={scheduled === opt.on}
              onClick={() => toggleSchedule(opt.on)}
              className={`rounded-md px-3 py-1.5 font-medium transition ${scheduled === opt.on ? "bg-foreground text-background" : "text-muted hover:text-foreground"}`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        {scheduled && (
          <input
            type="datetime-local"
            value={when}
            min={toLocalInput(new Date())}
            onChange={(e) => setWhen(e.target.value)}
            required
            aria-label="Дата и время публикации"
            className="input w-auto"
          />
        )}
      </div>
      {hasErrors && <p className="text-sm text-danger">Уберите файлы с ошибкой, чтобы опубликовать.</p>}
      {state?.error && <p className="text-sm text-danger">{state.error}</p>}
      {state?.ok === "published" && (
        <p className="text-sm text-success">
          {historyOnPage ? (
            "Готово! Результат по каждой соцсети — ниже."
          ) : (
            <>Готово! Результат по каждой соцсети — в <Link href="/app" className="link">«Публикациях»</Link>.</>
          )}
        </p>
      )}
      {state?.ok === "scheduled" && (
        <p className="text-sm text-success">
          Запланировано. Пост выйдет сам в указанное время
          {!historyOnPage && <> — его видно в <Link href="/app" className="link">«Публикациях»</Link></>}.
        </p>
      )}
      <button type="submit" disabled={pending || uploading || hasErrors} className="btn-primary">
        {pending
          ? scheduled ? "Сохраняем…" : "Публикуем…"
          : uploading ? "Ждём загрузку файлов…" : scheduled ? "Запланировать" : "Опубликовать сейчас"}
      </button>
    </form>
  );
}

// Date → строка для <input type="datetime-local"> в местном времени.
function toLocalInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function inAnHour() {
  const d = new Date();
  d.setHours(d.getHours() + 1);
  return d;
}
