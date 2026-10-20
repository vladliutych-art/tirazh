"use client";

import { useActionState, useState } from "react";
import { createAndPublish, type ComposeState } from "@/app/app/actions";
import { MediaPicker, type PickedMedia } from "@/components/media-picker";
import { CAPTION_LIMIT, TEXT_LIMIT } from "@/lib/media";

type Account = { id: string; title: string; platform: string };

export function Composer({ accounts, userId }: { accounts: Account[]; userId: string }) {
  const [text, setText] = useState("");
  const [media, setMedia] = useState<PickedMedia[]>([]);
  const [state, action, pending] = useActionState<ComposeState, FormData>(async (prev, formData) => {
    const result = await createAndPublish(prev, formData);
    if (result?.ok) {
      setText("");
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
      {hasErrors && <p className="text-sm text-danger">Уберите файлы с ошибкой, чтобы опубликовать.</p>}
      {state?.error && <p className="text-sm text-danger">{state.error}</p>}
      {state?.ok && <p className="text-sm text-success">Готово! Результат по каждой соцсети — ниже.</p>}
      <button type="submit" disabled={pending || uploading || hasErrors} className="btn-primary">
        {pending ? "Публикуем…" : uploading ? "Ждём загрузку файлов…" : "Опубликовать сейчас"}
      </button>
    </form>
  );
}
