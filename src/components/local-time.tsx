"use client";

// Время в часовом поясе пользователя (сервер может жить в UTC).
export function LocalTime({ iso, options }: { iso: string; options?: Intl.DateTimeFormatOptions }) {
  return (
    <time dateTime={iso} suppressHydrationWarning>
      {new Intl.DateTimeFormat("ru-RU", options ?? { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso))}
    </time>
  );
}
