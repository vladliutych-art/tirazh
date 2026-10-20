import Link from "next/link";
import { cookies } from "next/headers";
import { hideOnboarding } from "@/app/app/onboarding-actions";
import { SubmitButton } from "@/components/submit-button";
import { getUsage } from "@/lib/usage";

export const ONBOARDING_COOKIE = "tirazh_onboarding_hidden";

// Чек-лист первых шагов. Исчезает, когда всё сделано или пользователь его скрыл.
export async function Onboarding() {
  if ((await cookies()).get(ONBOARDING_COOKIE)) return null;
  const u = await getUsage();
  const steps = [
    { done: u.hasChannel, title: "Подключите канал", text: "Telegram-канал или группу VK", href: "/app/accounts", cta: "Подключить" },
    { done: u.hasPublished, title: "Опубликуйте первый пост", text: "Напишите пост ниже и нажмите «Опубликовать»", href: "#composer", cta: "К редактору" },
    { done: u.hasScheduled, title: "Запланируйте пост", text: "Выберите «Запланировать» — пост выйдет сам", href: "/app/calendar", cta: "Календарь" },
    { done: u.hasClip, title: "Сделайте клип в видеостудии", text: "Вертикальный клип с субтитрами из любого видео", href: "/app/studio", cta: "Видеостудия" },
    { done: u.hasClientOrTeam, title: "Подключите клиента или коллегу", text: "Включите согласование или пригласите в команду", href: "/app/projects", cta: "Проекты" },
  ];
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;

  return (
    <section className="card space-y-4 p-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">Первые шаги в «Тираже»</h2>
          <p className="text-sm text-muted">Выполнено {done} из {steps.length}</p>
        </div>
        <form action={hideOnboarding}>
          <SubmitButton pendingText="…" className="text-sm text-muted hover:text-foreground">Скрыть</SubmitButton>
        </form>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-background">
        <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${(done / steps.length) * 100}%` }} />
      </div>
      <ol className="space-y-2">
        {steps.map((s, i) => (
          <li key={s.title} className={`flex items-center gap-3 rounded-lg px-2 py-1.5 ${s.done ? "opacity-60" : ""}`}>
            <span
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${s.done ? "bg-success text-white" : "border border-border text-muted"}`}
              aria-hidden
            >
              {s.done ? "✓" : i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className={`text-sm font-medium ${s.done ? "line-through" : ""}`}>{s.title}</p>
              {!s.done && <p className="text-xs text-muted">{s.text}</p>}
            </div>
            {!s.done && (
              <Link href={s.href} className="shrink-0 text-sm font-medium text-accent hover:underline">{s.cta}</Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
