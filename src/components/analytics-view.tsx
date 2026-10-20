"use client";

import { useState, useSyncExternalStore } from "react";

export type StatPost = {
  id: string; // post_target id
  postId: string;
  at: string;
  text: string;
  channel: string;
  platform: string;
  views: number;
  reactions: number;
  forwards: number;
  comments: number;
};

const nf = new Intl.NumberFormat("ru-RU");
const WEEKDAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const BLOCKS = ["0–4", "4–8", "8–12", "12–16", "16–20", "20–24"];
const MIN_POSTS_FOR_TIME = 5;

const noopSubscribe = () => () => {};

// Аналитика проекта. Дни и часы считаются в часовом поясе браузера, поэтому рисуем на клиенте.
export function AnalyticsView({ posts }: { posts: StatPost[] }) {
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  if (!mounted) return <div className="card h-96 animate-pulse" />;

  if (!posts.length) {
    return (
      <div className="card p-6 text-sm text-muted">
        За этот период нет опубликованных постов со статистикой. Статистика обновляется каждые 15 минут.
      </div>
    );
  }

  const total = posts.reduce(
    (s, p) => ({
      views: s.views + p.views,
      reactions: s.reactions + p.reactions,
      forwards: s.forwards + p.forwards,
      comments: s.comments + p.comments,
    }),
    { views: 0, reactions: 0, forwards: 0, comments: 0 },
  );
  const engagement = total.views ? ((total.reactions + total.forwards + total.comments) / total.views) * 100 : 0;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        <Tile label="Публикаций" value={nf.format(posts.length)} />
        <Tile label="Просмотров" value={nf.format(total.views)} />
        <Tile label="Средний охват" value={nf.format(Math.round(total.views / posts.length))} hint="просмотров на публикацию" />
        <Tile label="Реакций" value={nf.format(total.reactions)} />
        <Tile label="Пересылок" value={nf.format(total.forwards)} />
        <Tile label="Вовлечённость" value={`${engagement.toFixed(1)}%`} hint="реакции, пересылки и комментарии от просмотров" />
      </div>

      <ViewsChart posts={posts} />
      <BestTime posts={posts} />
      <TopTable posts={posts} />
    </div>
  );
}

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="card p-4" title={hint}>
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
    </div>
  );
}

// Просмотры каждой публикации по порядку выхода. Одна серия — подпись в заголовке, без легенды.
function ViewsChart({ posts }: { posts: StatPost[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const sorted = [...posts].sort((a, b) => a.at.localeCompare(b.at));
  const max = Math.max(1, ...sorted.map((p) => p.views));
  const W = 720;
  const H = 200;
  const pad = { l: 36, r: 8, t: 10, b: 24 };
  const slot = (W - pad.l - pad.r) / sorted.length;
  const barW = Math.max(2, Math.min(28, slot - 2));
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  const ticks = [0, Math.round(max / 2), max];
  const dfmt = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short" });
  const h = hover !== null ? sorted[hover] : null;

  return (
    <section className="card space-y-3 p-5">
      <h2 className="font-semibold">Просмотры публикаций</h2>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Просмотры каждой публикации по дате выхода">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeWidth={1} />
              <text x={pad.l - 6} y={y(t)} textAnchor="end" dominantBaseline="middle" fontSize={10} fill="var(--muted)">
                {nf.format(t)}
              </text>
            </g>
          ))}
          {sorted.map((p, i) => {
            const x = pad.l + slot * i + (slot - barW) / 2;
            const top = y(p.views);
            const height = Math.max(1, H - pad.b - top);
            return (
              <g key={p.id} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                {/* Невидимая зона наведения шире столбика */}
                <rect x={pad.l + slot * i} y={pad.t} width={slot} height={H - pad.t - pad.b} fill="transparent" />
                <path
                  d={roundedTop(x, top, barW, height, Math.min(4, barW / 2))}
                  fill="var(--accent)"
                  opacity={hover === null || hover === i ? 1 : 0.45}
                />
              </g>
            );
          })}
          <text x={pad.l} y={H - 6} fontSize={10} fill="var(--muted)">{dfmt.format(new Date(sorted[0].at))}</text>
          <text x={W - pad.r} y={H - 6} fontSize={10} fill="var(--muted)" textAnchor="end">{dfmt.format(new Date(sorted.at(-1)!.at))}</text>
        </svg>
        {h && hover !== null && (
          <div
            className="pointer-events-none absolute z-10 w-56 -translate-x-1/2 rounded-lg border border-border bg-surface p-2 text-xs shadow-lg"
            style={{ left: `${((pad.l + slot * hover + slot / 2) / W) * 100}%`, top: 0 }}
          >
            <p className="text-muted">{new Intl.DateTimeFormat("ru-RU", { dateStyle: "medium", timeStyle: "short" }).format(new Date(h.at))} · {h.channel}</p>
            <p className="mt-1 line-clamp-2">{h.text || "Без текста"}</p>
            <p className="mt-1 font-semibold tabular-nums">{nf.format(h.views)} просмотров</p>
          </div>
        )}
      </div>
    </section>
  );
}

function roundedTop(x: number, y: number, w: number, h: number, r: number) {
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

// Средний охват по дню недели и времени выхода. Одна величина — один оттенок, светлее → темнее.
function BestTime({ posts }: { posts: StatPost[] }) {
  const cells = new Map<string, { sum: number; n: number }>();
  for (const p of posts) {
    const d = new Date(p.at);
    const key = `${(d.getDay() + 6) % 7}-${Math.floor(d.getHours() / 4)}`;
    const c = cells.get(key) ?? { sum: 0, n: 0 };
    cells.set(key, { sum: c.sum + p.views, n: c.n + 1 });
  }
  const avg = (k: string) => {
    const c = cells.get(k);
    return c ? c.sum / c.n : null;
  };
  const values = [...cells.keys()].map((k) => avg(k)!);
  const max = Math.max(1, ...values);
  const best = [...cells.keys()].sort((a, b) => avg(b)! - avg(a)!)[0];
  const [bestDay, bestBlock] = best.split("-").map(Number);

  return (
    <section className="card space-y-3 p-5">
      <div>
        <h2 className="font-semibold">Лучшее время для публикаций</h2>
        <p className="text-sm text-muted">
          {posts.length < MIN_POSTS_FOR_TIME
            ? `Нужно хотя бы ${MIN_POSTS_FOR_TIME} публикаций, чтобы выводы были надёжными. Пока данных мало.`
            : `Больше всего просмотров у постов, вышедших в ${WEEKDAYS[bestDay].toLowerCase()} с ${BLOCKS[bestBlock].replace("–", " до ")} ч.`}
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="text-xs">
          <thead>
            <tr>
              <th />
              {BLOCKS.map((b) => (
                <th key={b} className="px-1 pb-1 font-normal text-muted">{b}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {WEEKDAYS.map((day, d) => (
              <tr key={day}>
                <th className="pr-2 text-left font-normal text-muted">{day}</th>
                {BLOCKS.map((b, i) => {
                  const v = avg(`${d}-${i}`);
                  const n = cells.get(`${d}-${i}`)?.n ?? 0;
                  return (
                    <td key={b} className="p-0.5">
                      <div
                        title={v === null ? `${day}, ${b} ч — публикаций не было` : `${day}, ${b} ч — в среднем ${nf.format(Math.round(v))} просмотров (${n} публ.)`}
                        className="flex h-8 w-14 items-center justify-center rounded-md border border-border tabular-nums"
                        style={v === null ? undefined : { background: `color-mix(in srgb, var(--accent) ${Math.round(15 + 75 * (v / max))}%, var(--surface))`, color: v / max > 0.55 ? "white" : "var(--foreground)" }}
                      >
                        {v === null ? "" : nf.format(Math.round(v))}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted">Цифра в ячейке — средний охват постов, вышедших в это время. Пустые ячейки — публикаций не было.</p>
    </section>
  );
}

type SortKey = "views" | "reactions" | "forwards" | "er" | "at";

function TopTable({ posts }: { posts: StatPost[] }) {
  const [sort, setSort] = useState<SortKey>("views");
  const er = (p: StatPost) => (p.views ? ((p.reactions + p.forwards + p.comments) / p.views) * 100 : 0);
  const value = (p: StatPost) => (sort === "er" ? er(p) : sort === "at" ? new Date(p.at).getTime() : p[sort]);
  const rows = [...posts].sort((a, b) => value(b) - value(a));
  const dfmt = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  const head = (key: SortKey, label: string, right = true) => (
    <th className={`px-2 py-2 font-medium ${right ? "text-right" : "text-left"}`}>
      <button type="button" onClick={() => setSort(key)} className={sort === key ? "text-foreground" : "text-muted hover:text-foreground"}>
        {label}{sort === key ? " ↓" : ""}
      </button>
    </th>
  );

  return (
    <section className="card p-5">
      <h2 className="mb-3 font-semibold">Публикации</h2>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="border-b border-border text-xs">
            <tr>
              {head("at", "Дата", false)}
              <th className="px-2 py-2 text-left text-xs font-medium text-muted">Пост</th>
              {head("views", "Просмотры")}
              {head("reactions", "Реакции")}
              {head("forwards", "Пересылки")}
              {head("er", "Вовлечённость")}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((p) => (
              <tr key={p.id}>
                <td className="whitespace-nowrap px-2 py-2 text-muted">{dfmt.format(new Date(p.at))}</td>
                <td className="max-w-xs px-2 py-2">
                  <p className="line-clamp-1">{p.text || <span className="text-muted">Без текста</span>}</p>
                  <p className="text-xs text-muted">{p.channel} · {({ vk: "VK", instagram: "Instagram", threads: "Threads" } as Record<string, string>)[p.platform] ?? "Telegram"}</p>
                </td>
                <td className="px-2 py-2 text-right font-semibold tabular-nums">{nf.format(p.views)}</td>
                <td className="px-2 py-2 text-right tabular-nums">{nf.format(p.reactions)}</td>
                <td className="px-2 py-2 text-right tabular-nums">{nf.format(p.forwards)}</td>
                <td className="px-2 py-2 text-right tabular-nums">{er(p).toFixed(1)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
