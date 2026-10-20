import { Suspense } from "react";
import { CURRENT_PLAN, limitText, PLANS } from "@/lib/plans";
import { getUsage } from "@/lib/usage";

export const metadata = { title: "Тариф — Тираж" };

export default function PlanPage() {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Тариф</h1>
        <p className="mt-1 text-sm text-muted">Пока «Тираж» в тестовом запуске, все возможности доступны бесплатно и лимиты не ограничивают.</p>
      </div>
      <Suspense fallback={<div className="card h-64 animate-pulse" />}>
        <PlanContent />
      </Suspense>
    </div>
  );
}

async function PlanContent() {
  const u = await getUsage();
  const plan = PLANS.find((p) => p.id === CURRENT_PLAN)!;
  const rows = [
    { label: "Проекты", used: u.projectsOwned, limit: plan.limits.projects },
    { label: "Каналы", used: u.channelsOwned, limit: plan.limits.channels },
    { label: "Посты в этом месяце", used: u.postsThisMonth, limit: plan.limits.postsPerMonth },
    { label: "Клипы в этом месяце", used: u.clipsThisMonth, limit: plan.limits.clipsPerMonth },
    { label: "Приглашённые в команду", used: u.teamInvited, limit: plan.limits.teamInvites },
  ];

  return (
    <div className="space-y-8">
      <section className="card space-y-5 p-5">
        <div className="flex flex-wrap items-baseline gap-3">
          <h2 className="text-lg font-semibold">Ваш тариф: {plan.name}</h2>
          <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium">бесплатно</span>
        </div>
        <ul className="space-y-4">
          {rows.map((r) => {
            const over = r.limit !== null && r.used > r.limit;
            const share = r.limit ? Math.min(1, r.used / r.limit) : 0;
            return (
              <li key={r.label} className="space-y-1.5">
                <div className="flex items-center justify-between text-sm">
                  <span>{r.label}</span>
                  <span className={`tabular-nums ${over ? "font-medium text-accent" : "text-muted"}`}>
                    {r.used} из {r.limit === null ? "∞" : r.limit === 0 ? "0" : r.limit}
                  </span>
                </div>
                {r.limit !== null && r.limit > 0 && (
                  <div className="h-1.5 overflow-hidden rounded-full bg-background">
                    <div className={`h-full rounded-full ${over ? "bg-accent" : "bg-foreground/40"}`} style={{ width: `${share * 100}%` }} />
                  </div>
                )}
                {over && <p className="text-xs text-muted">Больше, чем в тарифе «{plan.name}» — на время теста ограничений нет.</p>}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Все тарифы</h2>
        <div className="grid gap-4 md:grid-cols-3">
          {PLANS.map((p) => (
            <div key={p.id} className={`card p-5 ${p.id === CURRENT_PLAN ? "border-accent" : ""}`}>
              <p className="font-semibold">{p.name}</p>
              <p className="mt-1 text-2xl font-bold">{p.priceByn === 0 ? "Бесплатно" : `${p.priceByn} BYN`}</p>
              {p.priceRub > 0 && <p className="text-xs text-muted">или {p.priceRub} ₽ в месяц</p>}
              <ul className="mt-4 space-y-1 text-sm text-muted">
                <li>Проекты: {limitText(p.limits.projects)}</li>
                <li>Каналов: {p.limits.channels}</li>
                <li>Постов: {limitText(p.limits.postsPerMonth, " в месяц")}</li>
                <li>Клипов: {limitText(p.limits.clipsPerMonth, " в месяц")}</li>
                <li>Аналитика: {p.limits.analyticsDays} дней</li>
              </ul>
              <p className="mt-4 text-sm font-medium">
                {p.id === CURRENT_PLAN ? <span className="text-success">✓ Текущий</span> : <span className="text-muted">Оплата появится после запуска</span>}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
