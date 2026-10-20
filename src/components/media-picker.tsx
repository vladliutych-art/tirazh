"use client";

import { useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { ACCEPTED_MIME, MAX_FILE_BYTES, MAX_MEDIA, MEDIA_BUCKET, mediaKind, type MediaItem } from "@/lib/media";

export type PickedMedia = {
  id: string;
  previewUrl: string;
  name: string;
  status: "uploading" | "ready" | "error";
  error?: string;
  item?: MediaItem;
};

type Props = {
  userId: string;
  value: PickedMedia[];
  onChange: (update: (prev: PickedMedia[]) => PickedMedia[]) => void;
};

const mb = (bytes: number) => `${Math.round(bytes / 1024 / 1024)} МБ`;

export function MediaPicker({ userId, value, onChange }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    const free = MAX_MEDIA - value.length;
    const list = Array.from(files).slice(0, Math.max(free, 0));

    for (const file of list) {
      const id = crypto.randomUUID();
      const kind = mediaKind(file.type);
      const base: PickedMedia = { id, previewUrl: URL.createObjectURL(file), name: file.name, status: "uploading" };

      if (!kind) {
        onChange((prev) => [...prev, { ...base, status: "error", error: "Формат не поддерживается" }]);
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        onChange((prev) => [...prev, { ...base, status: "error", error: `Больше ${mb(MAX_FILE_BYTES)}` }]);
        continue;
      }

      onChange((prev) => [...prev, base]);
      upload(file, id, kind, base.previewUrl);
    }
    if (inputRef.current) inputRef.current.value = "";
  }

  async function upload(file: File, id: string, kind: MediaItem["kind"], previewUrl: string) {
    const item = await uploadMediaFile(file, userId, id, kind, previewUrl).catch(() => null);
    onChange((prev) =>
      prev.map((p) =>
        p.id !== id ? p : item ? { ...p, status: "ready", item } : { ...p, status: "error", error: "Не загрузилось" },
      ),
    );
  }

  function remove(id: string) {
    onChange((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  }

  return (
    <div>
      {value.length > 0 && (
        <ul className="mb-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
          {value.map((m) => (
            <li key={m.id} className="relative aspect-square overflow-hidden rounded-lg border border-border bg-background">
              {m.item?.kind === "video" || m.name.match(/\.(mp4|mov|webm)$/i) ? (
                <video src={m.previewUrl} muted className="h-full w-full object-cover" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element -- локальный предпросмотр из blob:
                <img src={m.previewUrl} alt={m.name} className="h-full w-full object-cover" />
              )}
              {m.status !== "ready" && (
                <span
                  className={`absolute inset-0 flex items-center justify-center p-1 text-center text-xs font-medium ${
                    m.status === "error" ? "bg-danger/80 text-white" : "bg-black/45 text-white"
                  }`}
                >
                  {m.status === "error" ? m.error : "Загрузка…"}
                </span>
              )}
              <button
                type="button"
                onClick={() => remove(m.id)}
                aria-label={`Убрать ${m.name}`}
                className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-sm text-white hover:bg-black/80"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPTED_MIME.join(",")}
        className="hidden"
        onChange={(e) => addFiles(e.target.files)}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={value.length >= MAX_MEDIA}
        className="btn-secondary"
      >
        📎 Фото или видео {value.length > 0 && `(${value.length}/${MAX_MEDIA})`}
      </button>
    </div>
  );
}

// Загружает файл в личную папку хранилища и возвращает описание для поста.
export async function uploadMediaFile(
  file: File,
  userId: string,
  id: string,
  kind: MediaItem["kind"],
  previewUrl: string,
): Promise<MediaItem> {
  const ext = file.name.includes(".") ? file.name.split(".").pop()!.toLowerCase() : kind === "video" ? "mp4" : "jpg";
  const path = `${userId}/${id}.${ext}`;
  const [meta, { error }] = await Promise.all([
    kind === "video" ? readVideoMeta(previewUrl) : readImageMeta(previewUrl),
    createClient().storage.from(MEDIA_BUCKET).upload(path, file, { contentType: file.type }),
  ]);
  if (error) throw error;
  return { path, kind, mime: file.type, size: file.size, ...meta };
}

function readImageMeta(url: string): Promise<{ width?: number; height?: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve({});
    img.src = url;
  });
}

function readVideoMeta(url: string): Promise<{ width?: number; height?: number; duration?: number }> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.onloadedmetadata = () =>
      resolve({ width: video.videoWidth, height: video.videoHeight, duration: Math.round(video.duration) });
    video.onerror = () => resolve({});
    video.src = url;
  });
}
