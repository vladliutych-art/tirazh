"use client";

import Link from "next/link";
import { useActionState, useRef, useState } from "react";
import { deleteUnpublished, savePost, type ComposeState } from "@/app/app/actions";
import { AccountPicker } from "@/components/account-picker";
import { MediaPicker, type PickedMedia } from "@/components/media-picker";
import { RichTextarea } from "@/components/rich-textarea";
import { useHydrated } from "@/components/submit-button";
import { visibleLength, type Platform, type PostTexts } from "@/lib/formatting";
import { CAPTION_LIMIT, TEXT_LIMIT } from "@/lib/media";

type Account = { id: string; title: string; platform: string; meta_blocked_at?: string | null };

// Существующий черновик или запланированный пост, открытый на редактирование.
export type EditablePost = {
  id: string;
  text: string;
  texts: PostTexts;
  media: PickedMedia[];
  accountIds: string[];
  scheduledAt: string | null;
  approval: "pending" | "approved" | "changes" | null;
};

export function Composer({
  accounts,
  userId,
  project,
  post,
  initialMedia = [],
  initialScheduledAt,
  historyOnPage = true,
}: {
  accounts: Account[];
  userId: string;
  project: { id: string; approval_required: boolean };
  post?: EditablePost;
  initialMedia?: PickedMedia[];
  /** Для нового поста из календаря: сразу режим «Запланировать» на эту дату. */
  initialScheduledAt?: string;
  /** false — на странице нет истории, показываем ссылку на «Публикации». */
  historyOnPage?: boolean;
}) {
  const [text, setText] = useState(post?.text ?? "");
  // Кнопку «Удалить» включаем только после загрузки скриптов, иначе вопрос «Удалить?» не появится.
  const hydrated = useHydrated();
  const deleteConfirmed = useRef<HTMLInputElement>(null);
  const [texts, setTexts] = useState<PostTexts>(post?.texts ?? {});
  const [media, setMedia] = useState<PickedMedia[]>(post?.media ?? initialMedia);
  const [selected, setSelected] = useState(() => new Set(post ? post.accountIds : accounts.map((a) => a.id)));
  const startAt = post?.scheduledAt ?? initialScheduledAt ?? null;
  // В проекте с согласованием «сейчас» можно только для уже одобренного поста.
  const needsApproval = project.approval_required && post?.approval !== "approved";
  const [scheduled, setScheduled] = useState(!!startAt || needsApproval);
  const [when, setWhen] = useState(startAt ? toLocalInput(new Date(startAt)) : "");
  const [state, action, pending] = useActionState<ComposeState, FormData>(async (prev, formData) => {
    const result = await savePost(prev, formData);
    if (result?.ok && !post) {
      setText("");
      setTexts({});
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
  const length = visibleLength(text);
  const platforms = [...new Set(accounts.map((a) => a.platform as Platform))];

  function toggleOwnText(p: Platform) {
    setTexts((prev) => {
      const next = { ...prev };
      if (p in next) delete next[p];
      else next[p] = text;
      return next;
    });
  }
  // datetime-local даёт местное время без пояса — переводим в UTC здесь, в браузере.
  const scheduledIso = scheduled && when ? new Date(when).toISOString() : "";
  const blocked = pending || uploading || hasErrors;

  function toggleSchedule(on: boolean) {
    setScheduled(on);
    if (on && !when) setWhen(toLocalInput(inAnHour()));
  }

  return (
    <form action={action} className="card space-y-4 p-5">
      <input type="hidden" name="project_id" value={project.id} />
      {post && <input type="hidden" name="post_id" value={post.id} />}
      {post && <input type="hidden" name="id" value={post.id} />}
      <RichTextarea name="text" value={text} onChange={setText} placeholder="Что публикуем?" />
      <input type="hidden" name="texts" value={JSON.stringify(texts)} />
      {platforms.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted">Свой текст для:</span>
          {platforms.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => toggleOwnText(p)}
              aria-pressed={p in texts}
              className={`rounded-lg border px-2.5 py-1 font-medium ${p in texts ? "border-accent bg-accent-soft" : "border-border hover:border-foreground/30"}`}
            >
              {PLATFORM_NAMES[p]}
            </button>
          ))}
        </div>
      )}
      {platforms
        .filter((p) => p in texts)
        .map((p) => (
          <div key={p} className="space-y-1">
            <p className="text-sm font-medium">
              Текст для {PLATFORM_NAMES[p]}
              {p !== "telegram" && <span className="font-normal text-muted"> — форматирование здесь не поддерживается, уйдёт чистый текст</span>}
            </p>
            <RichTextarea value={texts[p] ?? ""} onChange={(v) => setTexts((prev) => ({ ...prev, [p]: v }))} rows={4} />
          </div>
        ))}
      <input type="hidden" name="media" value={JSON.stringify(ready)} />
      <input type="hidden" name="scheduled_at" value={scheduledIso} />
      <MediaPicker userId={userId} value={media} onChange={setMedia} />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <AccountPicker accounts={accounts} value={selected} onChange={setSelected} />
        <span className={`ml-auto text-xs ${length > TEXT_LIMIT ? "text-danger" : "text-muted"}`}>
          {length} / {limit}
        </span>
      </div>
      {accounts.some((a) => a.meta_blocked_at && selected.has(a.id)) && (
        <p className="rounded-lg bg-accent-soft px-3 py-2 text-xs">
          Meta сейчас блокирует доступ к{" "}
          {accounts.filter((a) => a.meta_blocked_at && selected.has(a.id)).map((a) => `${PLATFORM_NAMES[a.platform as Platform] ?? a.platform} ${a.title}`).join(", ")}
          {" "}— туда пост не уйдёт, в остальные соцсети уйдёт как обычно.
        </p>
      )}
      {media.length === 0 && accounts.some((a) => a.platform === "instagram") && (
        <p className="text-xs text-muted">В Instagram публикуются только посты с фото или видео — без них пост туда не уйдёт.</p>
      )}
      {media.length > 0 && accounts.some((a) => a.platform === "vk") && (
        <p className="text-xs text-muted">В VK уйдёт только текст: по ключу сообщества VK не принимает фото и видео.</p>
      )}
      {media.length > 0 && length > CAPTION_LIMIT && (
        <p className="text-xs text-muted">
          Подпись к медиа в Telegram — до {CAPTION_LIMIT} символов, поэтому текст уйдёт отдельным сообщением сразу после фото.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-lg border border-border p-0.5 text-sm" role="radiogroup" aria-label="Когда публиковать">
          {[
            { on: false, label: "Сейчас" },
            { on: true, label: "Запланировать" },
          ]
            .filter((opt) => opt.on || !needsApproval)
            .map((opt) => (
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

      {project.approval_required && (
        <p className="text-xs text-muted">
          {post?.approval === "approved"
            ? "Пост одобрен клиентом. Если поменять текст или файлы, он снова уйдёт на согласование."
            : "В этом проекте посты согласуются с клиентом: пост выйдет в выбранное время только после одобрения."}
        </p>
      )}
      {hasErrors && <p className="text-sm text-danger">Уберите файлы с ошибкой, чтобы продолжить.</p>}
      {state?.error && <p className="text-sm text-danger">{state.error}</p>}
      {state?.ok && <SuccessNote kind={state.ok} historyOnPage={historyOnPage} />}
      {pending && <div className="flow-bar" aria-hidden />}

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" name="intent" value={scheduled ? "schedule" : "publish"} disabled={blocked} className="btn-primary">
          {pending
            ? "Сохраняем…"
            : uploading
              ? "Ждём загрузку файлов…"
              : scheduled
                ? needsApproval
                  ? "Отправить на согласование"
                  : post?.scheduledAt ? "Сохранить расписание" : "Запланировать"
                : "Опубликовать сейчас"}
        </button>
        <button type="submit" name="intent" value="draft" disabled={blocked} className="btn-secondary">
          {post && !post.scheduledAt ? "Сохранить черновик" : "В черновики"}
        </button>
        {post && <Link href="/app" className="text-sm text-muted hover:text-foreground">Отмена</Link>}
        {post && (
          <>
            <input ref={deleteConfirmed} type="hidden" name="confirmed" defaultValue="" />
            <button
              type="submit"
              formAction={deleteUnpublished}
              name="from"
              value="editor"
              disabled={!hydrated}
              className="ml-auto text-sm text-muted hover:text-danger"
              onClick={(e) => {
                if (!confirm("Удалить этот пост? Файлы тоже удалятся.")) e.preventDefault();
                else if (deleteConfirmed.current) deleteConfirmed.current.value = "1";
              }}
            >
              Удалить
            </button>
          </>
        )}
      </div>
    </form>
  );
}

function SuccessNote({ kind, historyOnPage }: { kind: NonNullable<ComposeState>["ok"] & string; historyOnPage: boolean }) {
  const where = historyOnPage ? null : <> — в <Link href="/app" className="link">«Публикациях»</Link></>;
  return (
    <p className="text-sm text-success">
      {kind === "published" && (historyOnPage ? "Готово! Результат по каждой соцсети — ниже." : <>Готово! Результат по каждой соцсети{where}.</>)}
      {kind === "scheduled" && <>Запланировано. Пост выйдет сам в указанное время{where}.</>}
      {kind === "approval" && <>Отправлено на согласование. Пост выйдет в указанное время, когда клиент его одобрит{where}.</>}
      {kind === "draft" && <>Черновик сохранён{where ?? " — он в списке ниже"}.</>}
    </p>
  );
}

const PLATFORM_NAMES: Record<Platform, string> = { telegram: "Telegram", vk: "VK", instagram: "Instagram", threads: "Threads" };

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
