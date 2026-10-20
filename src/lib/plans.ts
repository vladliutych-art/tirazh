// Тарифы «Тиража». Пока только для показа: лимиты не ограничивают, оплата — после запуска.

export type PlanId = "start" | "pro" | "agency";

export type Plan = {
  id: PlanId;
  name: string;
  priceByn: number;
  priceRub: number;
  tagline: string;
  limits: {
    projects: number | null; // null — без ограничений
    channels: number;
    postsPerMonth: number | null;
    clipsPerMonth: number | null;
    teamInvites: number | null; // 0 — команды нет
    analyticsDays: number;
  };
  extras: string[];
};

export const PLANS: Plan[] = [
  {
    id: "start",
    name: "Старт",
    priceByn: 0,
    priceRub: 0,
    tagline: "Для блогера и первого канала",
    limits: { projects: 1, channels: 3, postsPerMonth: 30, clipsPerMonth: 3, teamInvites: 0, analyticsDays: 7 },
    extras: ["Форматирование и свой текст для каждой соцсети", "Календарь и черновики"],
  },
  {
    id: "pro",
    name: "Про",
    priceByn: 15,
    priceRub: 490,
    tagline: "Для SMM-специалиста с клиентами",
    limits: { projects: 3, channels: 15, postsPerMonth: null, clipsPerMonth: null, teamInvites: 1, analyticsDays: 30 },
    extras: ["Согласование постов с клиентом по ссылке", "Логотип проекта на клипах"],
  },
  {
    id: "agency",
    name: "Агентство",
    priceByn: 45,
    priceRub: 1490,
    tagline: "Для команды и многих брендов",
    limits: { projects: null, channels: 50, postsPerMonth: null, clipsPerMonth: null, teamInvites: null, analyticsDays: 30 },
    extras: ["Роли в команде: редактор и наблюдатель", "Выгрузка статистики"],
  },
];

export const CURRENT_PLAN: PlanId = "start"; // до запуска оплаты все на «Старте»

export function limitText(value: number | null, unit = "") {
  if (value === null) return "без ограничений";
  if (value === 0) return "—";
  return `${value}${unit}`;
}
