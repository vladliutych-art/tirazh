"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { deleteUnpublished, savePost, type ComposeState } from "@/app/app/actions";
import { MediaPicker, type PickedMedia } from "@/components/media-picker";
import { CAPTION_LIMIT, TEXT_LIMIT } from "@/lib/media";

type Account = { id: string; title: string; platform: string };

// Существующий черновик или запланированный пост, открытый на редактирование.
export type EditablePost = {
  id: string;
  text: string;
  media: PickedMedia[];
  accountIds: string[];
  scheduledAt: string | null;
};

export function Composer({
  accounts,
  userId,
  post,
  initialMedia = [],
  initialScheduledAt,
  historyOnPage = true,
}: {
  accounts: Account[];
  userId: string;
  post?: EditablePost;
  initialMedia?: PickedMedia[];
  /** Для нового поста из календаря: сразу режим «Запланировать» на эту дату. */
  initialScheduledAt?: string;
  /** false — на странице нет истории, показываем ссылку на «Публикации». */
  historyOnPage?: boolean;
}) {
  const [text, setText] = useState(post?.text ?? "");
  const [media, setMedia] = useState<PickedMedia[]>(post?.media ?? initialMedia);
  const startAt = post?.scheduledAt ?? initialScheduledAt ?? null;
  const [scheduled, setScheduled] = useState(!!startAt);
  const [when, setWhen] = useState(startAt ? toLocalInput(new Date(startAt)) : "");
  const [state, action, pending] = useActionState<ComposeState, FormData>(async (prev, formData) => {
    const result = await savePost(prev, formData);
    if (result?.ok && !post) {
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
  const selected = new Set(post ? post.accountIds : accounts.map((a) => a.id));
  const blocked = pending || uploading || hasErrors;

  function toggleSchedule(on: boolean) {
    setScheduled(on);
    if (on && !when) setWhen(toLocalInput(inAnHour()));
  }

  return (
    <form action={action} className="card space-y-4 p-5">
      {post && <input type="hidden" name="post_id" value={post.id} />}
      {post && <input type="hidden" name="id" value={post.id} />}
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
            <input type="checkbox" name="accounts" value={a.id} defaultChecked={selected.has(a.id)} className="accent-[var(--accent)]" />
            {a.title}
            <span className="text-xs text-muted">{a.platform === "vk" ? "VK" : "Telegram"}</span>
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
            onChange={(e) => setWhen(e.target.value)}
            aria-label="Дата и время публикации"
            className="input w-auto"
          />
        )}
      </div>

      {hasErrors && <p className="text-sm text-danger">Уберите файлы с ошибкой, чтобы продолжить.</p>}
      {state?.error && <p className="text-sm text-danger">{state.error}</p>}
      {state?.ok && <SuccessNote kind={state.ok} historyOnPage={historyOnPage} />}

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" name="intent" value={scheduled ? "schedule" : "publish"} disabled={blocked} className="btn-primary">
          {pending
            ? "Сохраняем…"
            : uploading
              ? "Ждём загрузку файлов…"
              : scheduled
                ? post?.scheduledAt ? "Сохранить расписание" : "Запланировать"
                : "Опубликовать сейчас"}
        </button>
        <button type="submit" name="intent" value="draft" disabled={blocked} className="btn-secondary">
          {post && !post.scheduledAt ? "Сохранить черновик" : "В черновики"}
        </button>
        {post && <Link href="/app" className="text-sm text-muted hover:text-foreground">Отмена</Link>}
        {post && (
          <button
            type="submit"
            formAction={deleteUnpublished}
            name="from"
            value="editor"
            className="ml-auto text-sm text-muted hover:text-danger"
            onClick={(e) => {
              if (!confirm("Удалить этот пост? Файлы тоже удалятся.")) e.preventDefault();
            }}
          >
            Удалить
          </button>
        )}
      </div>
    </form>
  );
}

function SuccessNote({ kind, historyOnPage }: { kind: "published" | "scheduled" | "draft"; historyOnPage: boolean }) {
  const where = historyOnPage ? null : <> — в <Link href="/app" className="link">«Публикациях»</Link></>;
  return (
    <p className="text-sm text-success">
      {kind === "published" && (historyOnPage ? "Готово! Результат по каждой соцсети — ниже." : <>Готово! Результат по каждой соцсети{where}.</>)}
      {kind === "scheduled" && <>Запланировано. Пост выйдет сам в указанное время{where}.</>}
      {kind === "draft" && <>Черновик сохранён{where ?? " — он в списке ниже"}.</>}
    </p>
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
