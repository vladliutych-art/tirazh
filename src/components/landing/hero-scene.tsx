"use client";

import { useEffect, useRef, useState } from "react";
import { siInstagram, siTelegram, siThreads, siVk, siYoutube } from "simple-icons";
import type { Network, NetworkId } from "./city-scene";

// Соцсети в сцене и их места в городе (единицы мира).
const NETWORKS: Network[] = [
  { id: "telegram", name: "Telegram", color: `#${siTelegram.hex}`, path: siTelegram.path, x: -9, z: -1.5, w: 2.8, d: 2.8, h: 2.8 },
  { id: "instagram", name: "Instagram", color: "#E1306C", path: siInstagram.path, x: 8, z: -7.5, w: 2.8, d: 2.8, h: 3.4 },
  { id: "threads", name: "Threads", color: "#111111", path: siThreads.path, x: 9, z: 5, w: 2.6, d: 2.6, h: 2.4 },
  { id: "vk", name: "VK", color: `#${siVk.hex}`, path: siVk.path, x: -3.5, z: 9, w: 2.8, d: 2.6, h: 2.6 },
  { id: "youtube", name: "YouTube", color: `#${siYoutube.hex}`, path: siYoutube.path, x: -8.5, z: -9.5, w: 3.2, d: 2.6, h: 3.8 },
];

const HINTS: Record<NetworkId, string> = {
  telegram: "Каналы и группы · форматирование · альбомы",
  instagram: "Фото, карусели и Reels",
  threads: "Текст, фото и видео",
  vk: "Группы и паблики",
  youtube: "Shorts — скоро",
};

// 3D-город с «Тиражом» в центре. WebGL нет — показываем спокойную заглушку.
export function HeroScene() {
  const ref = useRef<HTMLDivElement>(null);
  const [arrived, setArrived] = useState<NetworkId[]>([]);
  const [hover, setHover] = useState<{ id: NetworkId; x: number; y: number } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let dispose: (() => void) | undefined;
    let cancelled = false;
    import("./city-scene")
      .then(({ createCityScene }) => {
        if (cancelled) return;
        const s = createCityScene(el, NETWORKS, {
          onCycle: () => setArrived([]),
          onArrive: (id) => setArrived((a) => (a.includes(id) ? a : [...a, id])),
          onHover: (id, x, y) => setHover(id ? { id, x, y } : null),
        });
        dispose = s.dispose;
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      dispose?.();
    };
  }, []);

  const published = NETWORKS.filter((n) => n.id !== "youtube");
  const hoverNet = hover ? NETWORKS.find((n) => n.id === hover.id) : null;

  return (
    <div className="relative h-full w-full">
      {/* Город растворяется в фоне страницы: края затухают, без рамки. */}
      <div ref={ref} className="hero-fade absolute inset-0" aria-hidden />
      {failed && <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_45%,#ffd9c6,transparent_60%)]" />}

      <div className="hero-glass pointer-events-none absolute right-4 top-4 w-60 p-4 sm:right-[16%] sm:top-8">
        <div className="flex items-center justify-between text-sm font-semibold">
          <span>{arrived.length >= published.length ? "Пост опубликован" : "Публикуем…"}</span>
          <span className="text-xs font-medium text-muted">{arrived.filter((a) => a !== "youtube").length} из {published.length}</span>
        </div>
        <ul className="mt-3 space-y-2">
          {published.map((n) => {
            const done = arrived.includes(n.id);
            return (
              <li key={n.id} className="flex items-center gap-2 text-sm">
                <span className="flex h-6 w-6 items-center justify-center rounded-md" style={{ background: n.color }}>
                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-white" aria-hidden><path d={n.path} /></svg>
                </span>
                {n.name}
                <span className={`ml-auto flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold transition-all duration-300 ${done ? "scale-100 bg-success text-white" : "scale-75 bg-black/5 text-transparent"}`}>
                  ✓
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="hero-glass pointer-events-none absolute bottom-6 right-[16%] hidden w-56 p-4 sm:block">
        <div className="flex items-center justify-between text-sm font-semibold">
          Видеостудия <span className="text-xs font-medium text-muted">клип 3 из 5</span>
        </div>
        <p className="mt-1 text-xs text-muted">Субтитры · 9:16 · логотип</p>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-black/5">
          <div className="hero-progress h-full rounded-full" />
        </div>
      </div>

      {hover && hoverNet && (
        <div
          className="hero-glass pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-[130%] px-3 py-2 text-xs"
          style={{ left: hover.x, top: hover.y }}
        >
          <p className="font-semibold">{hoverNet.name}</p>
          <p className="text-muted">{HINTS[hoverNet.id]}</p>
        </div>
      )}
    </div>
  );
}
