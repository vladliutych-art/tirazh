"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, useTransition } from "react";
import { reschedulePost } from "@/app/app/actions";

export type CalendarPost = {
  id: string;
  text: string;
  status: string;
  at: string; // время выхода: scheduled_at или время публикации
  platforms: string[];
  hasMedia: boolean;
};

type View = "month" | "week";

const WEEKDAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

const statusStyle: Record<string, string> = {
  scheduled: "border-accent/40 bg-accent-soft",
  published: "border-success/30 bg-success/10",
  partial: "border-accent/60 bg-accent-soft",
  failed: "border-danger/40 bg-danger/10",
  publishing: "border-border bg-background",
  approval_pending: "border-dashed border-accent/60 bg-surface",
  approval_changes: "border-dashed border-danger/60 bg-danger/5",
};

// Календарь в часовом поясе пользователя: группировка по местным дням идёт в браузере.
export function CalendarView({
  posts,
  view: requestedView,
  viewChosen,
  anchor,
  editable,
}: {
  posts: CalendarPost[];
  view: View;
  /** false — пользователь вид не выбирал: на телефоне показываем неделю. */
  viewChosen: boolean;
  anchor: string;
  editable: boolean;
}) {
  const router = useRouter();
  const [pendingMove, startMove] = useTransition();
  const [dragId, setDragId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openDay, setOpenDay] = useState<string | null>(null);
  // Дни зависят от часового пояса браузера, поэтому рисуем календарь только на клиенте.
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const narrow = useSyncExternalStore(subscribeNarrow, isNarrow, () => false);
  if (!mounted) return <div className="card h-96 animate-pulse" />;
  const view: View = viewChosen ? requestedView : narrow ? "week" : requestedView;

  const anchorDate = parseDay(anchor);
  const days = view === "month" ? monthGrid(anchorDate) : weekDays(anchorDate);
  const todayKey = dayKey(new Date());

  const byDay = new Map<string, CalendarPost[]>();
  for (const p of posts) {
    const key = dayKey(new Date(p.at));
    byDay.set(key, [...(byDay.get(key) ?? []), p]);
  }
  for (const list of byDay.values()) list.sort((a, b) => a.at.localeCompare(b.at));

  const prev = shift(anchorDate, view, -1);
  const next = shift(anchorDate, view, 1);
  const title =
    view === "month"
      ? new Intl.DateTimeFormat("ru-RU", { month: "long", year: "numeric" }).format(anchorDate)
      : `${fmtShort(days[0])} — ${fmtShort(days[6])}`;

  function drop(day: Date) {
    const post = posts.find((p) => p.id === dragId);
    setDragId(null);
    if (!post || !(post.status === "scheduled" || post.status.startsWith("approval_"))) return;
    // Переносим на другой день, сохраняя время суток.
    const old = new Date(post.at);
    const target = new Date(day);
    target.setHours(old.getHours(), old.getMinutes(), 0, 0);
    if (dayKey(target) === dayKey(old)) return;
    startMove(async () => {
      const res = await reschedulePost(post.id, target.toISOString());
      setError(res.error ?? null);
      router.refresh();
    });
  }

  return (
    <div className="space-y-4" suppressHydrationWarning>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1">
          <Link href={`/app/calendar?view=${view}&d=${dayKey(prev)}`} className="btn-secondary px-3" aria-label="Назад">←</Link>
          <Link href={`/app/calendar?view=${view}&d=${dayKey(new Date())}`} className="btn-secondary">Сегодня</Link>
          <Link href={`/app/calendar?view=${view}&d=${dayKey(next)}`} className="btn-secondary px-3" aria-label="Вперёд">→</Link>
        </div>
        <h2 className="text-lg font-semibold capitalize" suppressHydrationWarning>{title}</h2>
        <div className="ml-auto inline-flex rounded-lg border border-border p-0.5 text-sm">
          {(["month", "week"] as View[]).map((v) => (
            <Link
              key={v}
              href={`/app/calendar?view=${v}&d=${anchor}`}
              className={`rounded-md px-3 py-1.5 font-medium ${view === v ? "bg-foreground text-background" : "text-muted hover:text-foreground"}`}
            >
              {v === "month" ? "Месяц" : "Неделя"}
            </Link>
          ))}
        </div>
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      {pendingMove && <p className="text-sm text-muted">Переносим…</p>}

      {narrow && view === "week" ? (
        <WeekList days={days} byDay={byDay} todayKey={todayKey} editable={editable} />
      ) : narrow ? (
        <CompactMonth
          days={days}
          byDay={byDay}
          todayKey={todayKey}
          anchorMonth={anchorDate.getMonth()}
          openDay={openDay}
          onOpen={setOpenDay}
          editable={editable}
        />
      ) : (
      <div className="overflow-x-auto">
        <div className="grid min-w-[720px] grid-cols-7 overflow-hidden rounded-xl border border-border bg-border gap-px">
          {WEEKDAYS.map((d) => (
            <div key={d} className="bg-surface px-2 py-1.5 text-xs font-medium text-muted">{d}</div>
          ))}
          {days.map((day) => {
            const key = dayKey(day);
            const list = byDay.get(key) ?? [];
            const otherMonth = view === "month" && day.getMonth() !== anchorDate.getMonth();
            const past = key < todayKey;
            return (
              <div
                key={key}
                onDragOver={(e) => {
                  if (dragId && !past) e.preventDefault();
                }}
                onDrop={() => drop(day)}
                className={`group flex flex-col gap-1 bg-surface p-1.5 ${view === "month" ? "min-h-28" : "min-h-80"} ${otherMonth ? "opacity-50" : ""} ${dragId && !past ? "hover:bg-accent-soft" : ""}`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-medium ${key === todayKey ? "bg-accent text-white" : "text-muted"}`}
                    suppressHydrationWarning
                  >
                    {day.getDate()}
                  </span>
                  {!past && editable && (
                    <Link
                      href={`/app/posts/new?at=${encodeURIComponent(atTen(day).toISOString())}`}
                      className="rounded px-1.5 text-sm text-muted opacity-0 hover:bg-background hover:text-accent group-hover:opacity-100 focus:opacity-100"
                      aria-label={`Новый пост на ${fmtShort(day)}`}
                    >
                      +
                    </Link>
                  )}
                </div>
                {list.map((p) => (
                  <PostChip key={p.id} post={p} editable={editable} expanded={view === "week"} onDragStart={() => setDragId(p.id)} onDragEnd={() => setDragId(null)} />
                ))}
              </div>
            );
          })}
        </div>
      </div>
      )}
      {editable && !narrow && <p className="text-xs text-muted">Запланированный пост можно перетащить на другой день — время сохранится. «+» в дне — новый пост на эту дату.</p>}
    </div>
  );
}

function PostChip({ post, editable: canEditPosts, expanded, onDragStart, onDragEnd }: { post: CalendarPost; editable: boolean; expanded: boolean; onDragStart: () => void; onDragEnd: () => void }) {
  const time = new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit" }).format(new Date(post.at));
  const editable = canEditPosts && (post.status === "scheduled" || post.status.startsWith("approval_"));
  const body = (
    <>
      <span className="font-semibold tabular-nums" suppressHydrationWarning>{time}</span>{" "}
      {post.hasMedia && "📎 "}
      <span className={expanded ? "line-clamp-4" : "line-clamp-1"}>{post.text || "Без текста"}</span>
      <span className="mt-0.5 block text-[10px] uppercase tracking-wide text-muted">
        {post.platforms.map((p) => ({ vk: "VK", instagram: "IG", threads: "TH" })[p] ?? "TG").join(" · ")}
        {post.status === "failed" && " · ошибка"}
        {post.status === "partial" && " · частично"}
        {post.status === "approval_pending" && " · на согласовании"}
        {post.status === "approval_changes" && " · нужны правки"}
      </span>
    </>
  );
  const className = `block rounded-md border px-1.5 py-1 text-xs ${statusStyle[post.status] ?? statusStyle.publishing}`;

  return editable ? (
    <Link href={`/app/posts/${post.id}`} draggable onDragStart={onDragStart} onDragEnd={onDragEnd} className={`${className} cursor-grab hover:border-accent`}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}

// --- телефон: неделя списком и компактный месяц ---

const NARROW = "(max-width: 639px)";
function subscribeNarrow(onChange: () => void) {
  const mq = window.matchMedia(NARROW);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}
function isNarrow() {
  return window.matchMedia(NARROW).matches;
}

const dayTitle = new Intl.DateTimeFormat("ru-RU", { weekday: "short", day: "numeric", month: "short" });

function NewPostLink({ day }: { day: Date }) {
  return (
    <Link
      href={`/app/posts/new?at=${encodeURIComponent(atTen(day).toISOString())}`}
      className="rounded-lg border border-border px-2.5 py-0.5 text-sm text-muted hover:text-accent"
      aria-label={`Новый пост на ${fmtShort(day)}`}
    >
      +
    </Link>
  );
}

function DayPosts({ list, editable }: { list: CalendarPost[]; editable: boolean }) {
  if (!list.length) return <p className="text-xs text-muted">Постов нет</p>;
  return list.map((p) => <PostChip key={p.id} post={p} editable={editable} expanded onDragStart={() => {}} onDragEnd={() => {}} />);
}

function WeekList({ days, byDay, todayKey, editable }: { days: Date[]; byDay: Map<string, CalendarPost[]>; todayKey: string; editable: boolean }) {
  return (
    <ul className="card divide-y divide-border">
      {days.map((day) => {
        const key = dayKey(day);
        return (
          <li key={key} className="space-y-2 p-3">
            <div className="flex items-center gap-2">
              <span className={`text-sm font-semibold ${key === todayKey ? "text-accent" : ""}`} suppressHydrationWarning>
                {dayTitle.format(day)}
                {key === todayKey && " · сегодня"}
              </span>
              <span className="ml-auto" />
              {editable && key >= todayKey && <NewPostLink day={day} />}
            </div>
            <DayPosts list={byDay.get(key) ?? []} editable={editable} />
          </li>
        );
      })}
    </ul>
  );
}

const dotColor: Record<string, string> = {
  scheduled: "bg-accent",
  published: "bg-success",
  partial: "bg-accent",
  failed: "bg-danger",
  approval_pending: "bg-accent/50",
  approval_changes: "bg-danger/60",
};

function CompactMonth({
  days,
  byDay,
  todayKey,
  anchorMonth,
  openDay,
  onOpen,
  editable,
}: {
  days: Date[];
  byDay: Map<string, CalendarPost[]>;
  todayKey: string;
  anchorMonth: number;
  openDay: string | null;
  onOpen: (key: string | null) => void;
  editable: boolean;
}) {
  const open = openDay ? days.find((d) => dayKey(d) === openDay) : undefined;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-xl border border-border bg-border">
        {WEEKDAYS.map((d) => (
          <div key={d} className="bg-surface py-1 text-center text-[11px] font-medium text-muted">{d}</div>
        ))}
        {days.map((day) => {
          const key = dayKey(day);
          const list = byDay.get(key) ?? [];
          return (
            <button
              key={key}
              type="button"
              onClick={() => onOpen(openDay === key ? null : key)}
              aria-pressed={openDay === key}
              aria-label={`${fmtShort(day)}: постов ${list.length}`}
              className={`flex h-14 flex-col items-center gap-1 pt-1.5 ${openDay === key ? "bg-accent-soft" : "bg-surface"} ${day.getMonth() !== anchorMonth ? "opacity-40" : ""}`}
            >
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium ${key === todayKey ? "bg-accent text-white" : ""}`}
                suppressHydrationWarning
              >
                {day.getDate()}
              </span>
              <span className="flex gap-0.5">
                {list.slice(0, 3).map((p) => (
                  <span key={p.id} className={`h-1.5 w-1.5 rounded-full ${dotColor[p.status] ?? "bg-muted"}`} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      {open && openDay ? (
        <div className="card space-y-2 p-3">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold" suppressHydrationWarning>{dayTitle.format(open)}</span>
            <span className="ml-auto" />
            {editable && openDay >= todayKey && <NewPostLink day={open} />}
          </div>
          <DayPosts list={byDay.get(openDay) ?? []} editable={editable} />
        </div>
      ) : (
        <p className="text-xs text-muted">Нажмите на день, чтобы увидеть его посты.</p>
      )}
    </div>
  );
}

const noopSubscribe = () => () => {};

// --- даты (местное время) ---

function parseDay(s: string) {
  const [y, m, d] = s.split("-").map(Number);
  return y && m && d ? new Date(y, m - 1, d) : new Date();
}

export function dayKey(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function startOfWeek(d: Date) {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  r.setDate(r.getDate() - ((r.getDay() + 6) % 7)); // неделя с понедельника
  return r;
}

function weekDays(d: Date) {
  const start = startOfWeek(d);
  return Array.from({ length: 7 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
}

function monthGrid(d: Date) {
  const first = new Date(d.getFullYear(), d.getMonth(), 1);
  const start = startOfWeek(first);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  const days: Date[] = [];
  for (let cur = start; cur <= last || days.length % 7 !== 0; cur = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + 1)) {
    days.push(cur);
  }
  return days;
}

function shift(d: Date, view: View, dir: number) {
  return view === "month"
    ? new Date(d.getFullYear(), d.getMonth() + dir, 1)
    : new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 * dir);
}

function atTen(d: Date) {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 10, 0);
  // Если сегодня уже позже 10:00 — ставим через час от текущего момента.
  const soon = new Date();
  soon.setHours(soon.getHours() + 1, 0, 0, 0);
  return r < soon ? soon : r;
}

function fmtShort(d: Date) {
  return new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short" }).format(d);
}
