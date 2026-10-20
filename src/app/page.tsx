import Link from "next/link";
import { limitText, PLANS } from "@/lib/plans";

const networks = [
  { name: "Telegram", status: "готово" },
  { name: "VK", status: "текст" },
  { name: "YouTube Shorts", status: "скоро" },
  { name: "Rutube", status: "скоро" },
  { name: "Дзен", status: "скоро" },
  { name: "ОК", status: "скоро" },
  { name: "Instagram", status: "скоро" },
  { name: "TikTok", status: "скоро" },
];

const faq = [
  {
    q: "Это правда бесплатно?",
    a: "Да. Тариф «Старт» бесплатный навсегда: 1 проект, 3 канала, 30 постов и 3 клипа в месяц. Карта не нужна.",
  },
  {
    q: "Клиенту нужно регистрироваться, чтобы согласовать пост?",
    a: "Нет. Вы отправляете ему ссылку — он видит посты так, как они выйдут, и нажимает «Одобрить» или «Нужны правки». Вам сразу приходит уведомление в Telegram.",
  },
  {
    q: "Куда уходят мои видео в видеостудии?",
    a: "Никуда, пока вы не нажмёте «Создать клип»: нарезка, субтитры и музыка обрабатываются прямо в вашем браузере. На сервер загружается только готовый клип.",
  },
  {
    q: "Почему в VK уходит только текст?",
    a: "VK сейчас разрешает сторонним сервисам публиковать фото и видео только с расширенными правами, которые новым приложениям не выдаёт. Текст и ссылки работают уже сейчас.",
  },
  {
    q: "Нужно ли давать пароль от Telegram?",
    a: "Нет. Вы добавляете бота «Тиража» администратором в канал с правом публикации — и всё. Удалите бота, и доступ пропадёт.",
  },
];

export default function Home() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-5">
        <span className="text-xl font-bold tracking-tight">Тираж</span>
        <nav className="flex items-center gap-4 text-sm">
          <a href="#features" className="hidden hover:text-accent sm:inline">Возможности</a>
          <a href="#pricing" className="hidden hover:text-accent sm:inline">Тарифы</a>
          <Link href="/login" className="font-medium hover:text-accent">Войти</Link>
          <Link href="/signup" className="btn-primary">Начать бесплатно</Link>
        </nav>
      </header>

      <main className="flex-1">
        {/* Первый экран */}
        <section className="mx-auto grid w-full max-w-6xl items-center gap-12 px-4 py-12 sm:py-20 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <p className="text-sm font-semibold uppercase tracking-widest text-accent">Для SMM, маркетологов и блогеров</p>
            <h1 className="mt-4 text-4xl font-bold leading-[1.1] tracking-tight sm:text-6xl">
              Один пост —<br />тиражом во все соцсети
            </h1>
            <p className="mt-6 max-w-xl text-lg text-muted">
              Пишите один раз, публикуйте везде. Нарезайте клипы с субтитрами, согласуйте посты с клиентом по ссылке и смотрите, что заходит аудитории.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/signup" className="btn-primary px-6 py-3 text-base">Попробовать бесплатно</Link>
              <a href="#features" className="btn-secondary px-6 py-3 text-base">Что умеет</a>
            </div>
            <p className="mt-4 text-sm text-muted">Бесплатный тариф навсегда · без карты · на русском</p>
          </div>
          <HeroMock />
        </section>

        {/* Площадки */}
        <section className="border-y border-border bg-surface">
          <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-2 px-4 py-5">
            <span className="mr-2 text-sm font-medium">Площадки:</span>
            {networks.map((n) => (
              <span
                key={n.name}
                className={`rounded-full border px-3 py-1 text-sm ${n.status === "готово" ? "border-accent bg-accent-soft font-medium" : "border-border text-muted"}`}
              >
                {n.name}
                {n.status !== "готово" && <span className="text-xs"> · {n.status}</span>}
              </span>
            ))}
          </div>
        </section>

        {/* Возможности */}
        <section id="features" className="mx-auto w-full max-w-6xl scroll-mt-8 space-y-20 px-4 py-20">
          <Feature
            eyebrow="Публикация"
            title="Пишете один раз — выходит везде"
            text="Фото, видео и альбомы, форматирование, свой текст для каждой соцсети. Сейчас или по расписанию — посты выйдут сами, а в истории видно, что и где опубликовано."
            mock={<CalendarMock />}
          />
          <Feature
            reverse
            eyebrow="Видеостудия"
            title="Из одного видео — неделя контента"
            text="Отметьте несколько отрезков, и «Тираж» сделает вертикальные клипы 9:16 с автоматическими субтитрами, музыкой, логотипом и обложкой. Каждый клип сразу ложится в черновики."
            mock={<StudioMock />}
          />
          <Feature
            eyebrow="Клиенты и команда"
            title="Согласование без переписки в мессенджерах"
            text="Отдельный проект на каждого клиента. Клиент одобряет посты по ссылке без регистрации, неодобренное не выйдет. Пригласите коллег: редактор готовит посты, наблюдатель только смотрит."
            mock={<ApprovalMock />}
          />
          <Feature
            reverse
            eyebrow="Аналитика"
            title="Видно, что заходит"
            text="Просмотры, реакции и пересылки каждого поста в Telegram, средний охват и вовлечённость. И подсказка, в какое время ваши посты смотрят лучше всего."
            mock={<AnalyticsMock />}
          />
        </section>

        {/* Тарифы */}
        <section id="pricing" className="scroll-mt-8 border-t border-border bg-surface">
          <div className="mx-auto w-full max-w-6xl px-4 py-20">
            <h2 className="text-3xl font-bold tracking-tight">Тарифы</h2>
            <p className="mt-2 text-muted">Начните бесплатно — платные тарифы понадобятся, когда клиентов станет больше.</p>
            <div className="mt-10 grid gap-4 lg:grid-cols-3">
              {PLANS.map((p) => (
                <div key={p.id} className={`card flex flex-col p-6 ${p.id === "pro" ? "border-accent ring-1 ring-accent" : ""}`}>
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-semibold">{p.name}</h3>
                    {p.id === "pro" && <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-medium text-white">Популярный</span>}
                  </div>
                  <p className="mt-1 text-sm text-muted">{p.tagline}</p>
                  <p className="mt-5">
                    {p.priceByn === 0 ? (
                      <span className="text-4xl font-bold">Бесплатно</span>
                    ) : (
                      <>
                        <span className="text-4xl font-bold">{p.priceByn} BYN</span>
                        <span className="text-muted"> / мес</span>
                        <span className="block text-sm text-muted">или {p.priceRub} ₽ в месяц</span>
                      </>
                    )}
                  </p>
                  <ul className="mt-6 flex-1 space-y-2 text-sm">
                    <Li>Проекты: {limitText(p.limits.projects)}</Li>
                    <Li>Каналов: {p.limits.channels}</Li>
                    <Li>Постов в месяц: {limitText(p.limits.postsPerMonth)}</Li>
                    <Li>Клипов в видеостудии: {limitText(p.limits.clipsPerMonth, " в месяц")}</Li>
                    <Li>Команда: {p.limits.teamInvites === 0 ? "—" : p.limits.teamInvites === null ? "без ограничений" : `${p.limits.teamInvites} приглашённый`}</Li>
                    <Li>Аналитика за {p.limits.analyticsDays} дней</Li>
                    {p.extras.map((e) => (
                      <Li key={e}>{e}</Li>
                    ))}
                  </ul>
                  <Link href="/signup" className={`mt-6 ${p.id === "pro" ? "btn-primary" : "btn-secondary"}`}>
                    {p.priceByn === 0 ? "Начать бесплатно" : "Попробовать"}
                  </Link>
                </div>
              ))}
            </div>
            <p className="mt-4 text-xs text-muted">Пока сервис в тестовом запуске, все возможности доступны бесплатно.</p>
          </div>
        </section>

        {/* Вопросы */}
        <section className="mx-auto w-full max-w-3xl px-4 py-20">
          <h2 className="text-3xl font-bold tracking-tight">Вопросы и ответы</h2>
          <div className="mt-8 divide-y divide-border rounded-xl border border-border bg-surface">
            {faq.map((f) => (
              <details key={f.q} className="group p-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                  {f.q}
                  <span className="text-muted transition group-open:rotate-45">+</span>
                </summary>
                <p className="mt-3 text-sm text-muted">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="mx-auto w-full max-w-6xl px-4 pb-20">
          <div className="rounded-2xl bg-foreground px-6 py-12 text-center text-background sm:px-12">
            <h2 className="text-3xl font-bold tracking-tight">Сэкономьте часы на публикациях</h2>
            <p className="mx-auto mt-3 max-w-xl opacity-75">Подключите канал за минуту и опубликуйте первый пост уже сегодня.</p>
            <Link href="/signup" className="btn-primary mt-8 px-6 py-3 text-base">Начать бесплатно</Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-6 text-sm text-muted">
          <span>© Тираж</span>
          <span>Сделано в Беларуси</span>
        </div>
      </footer>
    </div>
  );
}

function Li({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex gap-2">
      <span className="text-accent">✓</span>
      <span>{children}</span>
    </li>
  );
}

function Feature({ eyebrow, title, text, mock, reverse }: { eyebrow: string; title: string; text: string; mock: React.ReactNode; reverse?: boolean }) {
  return (
    <div className="grid items-center gap-10 lg:grid-cols-2">
      <div className={reverse ? "lg:order-2" : ""}>
        <p className="text-sm font-semibold uppercase tracking-widest text-accent">{eyebrow}</p>
        <h2 className="mt-3 text-3xl font-bold tracking-tight">{title}</h2>
        <p className="mt-4 text-muted">{text}</p>
      </div>
      <div className={reverse ? "lg:order-1" : ""}>{mock}</div>
    </div>
  );
}

// --- Макеты интерфейса (вместо скриншотов) ---

function HeroMock() {
  return (
    <div className="card relative space-y-4 p-5 shadow-xl" aria-hidden>
      <div className="h-24 rounded-lg border border-border bg-background p-3 text-sm">
        <b>Новинка недели</b> уже в продаже 🔥<br />
        <span className="text-muted">Заходите в гости — первым трём покупателям подарок.</span>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {["#f3c6b8", "#e8492b", "#16161a"].map((c) => (
          <div key={c} className="aspect-square rounded-md" style={{ background: c, opacity: 0.85 }} />
        ))}
      </div>
      <div className="flex flex-wrap gap-2 text-xs">
        {["Telegram · Кофейня", "VK · Кофейня", "Telegram · Акции"].map((c) => (
          <span key={c} className="rounded-full border border-accent bg-accent-soft px-2.5 py-1 font-medium">✓ {c}</span>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <span className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white">Опубликовать везде</span>
        <span className="text-xs text-muted">или запланировать на пт, 18:00</span>
      </div>
      <div className="absolute -bottom-4 -right-3 rounded-lg border border-border bg-surface px-3 py-2 text-xs shadow-lg">
        <span className="text-success">✓</span> Опубликовано в 3 каналах
      </div>
    </div>
  );
}

function CalendarMock() {
  const days = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
  const posts: Record<number, string[]> = { 0: ["10:00 Анонс"], 2: ["12:30 Клип", "18:00 Опрос"], 4: ["18:00 Акция"], 5: ["11:00 Клип"] };
  return (
    <div className="card p-4 shadow-lg" aria-hidden>
      <div className="grid grid-cols-7 gap-1">
        {days.map((d, i) => (
          <div key={d} className="min-h-28 rounded-md bg-background p-1.5">
            <p className="text-[10px] text-muted">{d}</p>
            {(posts[i] ?? []).map((p) => (
              <p key={p} className="mt-1 truncate rounded border border-accent/40 bg-accent-soft px-0.5 py-0.5 text-[9px] sm:px-1 sm:text-[10px]">
                {p.split(" ")[0]}
                <span className="hidden sm:inline"> {p.split(" ").slice(1).join(" ")}</span>
              </p>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function StudioMock() {
  return (
    <div className="card flex gap-4 p-4 shadow-lg" aria-hidden>
      <div className="flex-1 space-y-3">
        <div className="aspect-video rounded-md bg-foreground/90" />
        <div className="flex flex-wrap gap-1.5 text-[11px]">
          {["Клип 1 0:10–0:25", "Клип 2 1:40–2:05", "Клип 3 4:12–4:30"].map((c, i) => (
            <span key={c} className={`rounded border px-1.5 py-0.5 ${i === 0 ? "border-accent bg-accent-soft" : "border-border"}`}>{c}</span>
          ))}
        </div>
        <div className="h-2 rounded-full bg-background">
          <div className="h-2 w-2/3 rounded-full bg-accent" />
        </div>
      </div>
      <div className="relative w-24 shrink-0 overflow-hidden rounded-md bg-foreground/90 sm:w-28" style={{ aspectRatio: "9 / 16" }}>
        <span className="absolute right-1.5 top-1.5 rounded bg-white/90 px-1 text-[8px] font-bold text-foreground">LOGO</span>
        <span className="absolute inset-x-1 bottom-6 text-center text-[10px] font-extrabold leading-tight text-white" style={{ textShadow: "0 0 3px #000" }}>
          ТРИ ОШИБКИ НОВИЧКА
        </span>
      </div>
    </div>
  );
}

function ApprovalMock() {
  return (
    <div className="card space-y-3 p-5 shadow-lg" aria-hidden>
      <p className="text-xs text-muted">Согласование · Кофейня «Зерно»</p>
      <div className="rounded-lg border border-accent p-3 text-sm">
        <p className="text-xs font-semibold">пт, 18:00 · Telegram, VK</p>
        <p className="mt-1">Пятничный раф со скидкой 20% ☕️</p>
        <div className="mt-3 flex gap-2">
          <span className="rounded-md bg-accent px-3 py-1 text-xs font-semibold text-white">Одобрить</span>
          <span className="rounded-md border border-border px-3 py-1 text-xs">Нужны правки</span>
        </div>
      </div>
      <p className="rounded-lg bg-background px-3 py-2 text-xs">✅ Клиент одобрил пост — пришло в Telegram</p>
    </div>
  );
}

function AnalyticsMock() {
  const bars = [32, 48, 41, 75, 52, 88, 64, 70, 95, 58];
  return (
    <div className="card space-y-4 p-5 shadow-lg" aria-hidden>
      <div className="grid grid-cols-3 gap-2 text-center">
        {[
          ["12 480", "просмотров"],
          ["1 040", "средний охват"],
          ["6,8%", "вовлечённость"],
        ].map(([v, l]) => (
          <div key={l} className="rounded-lg bg-background p-2">
            <p className="text-lg font-bold">{v}</p>
            <p className="text-[10px] text-muted">{l}</p>
          </div>
        ))}
      </div>
      <div className="flex h-28 items-end gap-1.5">
        {bars.map((h, i) => (
          <div key={i} className="flex-1 rounded-t bg-accent" style={{ height: `${h}%`, opacity: i === 8 ? 1 : 0.7 }} />
        ))}
      </div>
      <p className="text-xs text-muted">Лучшее время: среда, 12–16 ч</p>
    </div>
  );
}
