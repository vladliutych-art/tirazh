import Link from "next/link";
import { IconCalendar, IconChart, IconCheck, IconFilm, IconSend, IconUsers } from "@/components/icons";
import { HeroScene } from "@/components/landing/hero-scene";
import { Logo } from "@/components/logo";
import { limitText, PLANS } from "@/lib/plans";

const networks = [
  { name: "Telegram", status: "готово" },
  { name: "Instagram", status: "готово" },
  { name: "Threads", status: "готово" },
  { name: "VK", status: "текст" },
  { name: "YouTube Shorts", status: "скоро" },
  { name: "Rutube", status: "скоро" },
  { name: "Дзен", status: "скоро" },
  { name: "ОК", status: "скоро" },
];

const tiles = [
  { icon: IconSend, title: "Публикация", text: "везде за один клик" },
  { icon: IconFilm, title: "Видеостудия", text: "клипы с субтитрами" },
  { icon: IconCalendar, title: "Календарь", text: "контент-план" },
  { icon: IconCheck, title: "Согласование", text: "клиент по ссылке" },
  { icon: IconChart, title: "Аналитика", text: "что заходит" },
  { icon: IconUsers, title: "Команда", text: "роли и доступы" },
];

const features = [
  {
    icon: IconSend,
    eyebrow: "Публикация",
    title: "Пишете один раз — выходит везде",
    text: "Фото, видео, альбомы и карусели, форматирование и свой текст для каждой соцсети. Сейчас или по расписанию — а в истории видно, что и где вышло.",
    points: ["Telegram, Instagram, Threads, VK", "Отложенная публикация и черновики", "Понятные причины, если площадка отказала"],
  },
  {
    icon: IconFilm,
    eyebrow: "Видеостудия",
    title: "Из одного видео — неделя контента",
    text: "Отметьте несколько отрезков — «Тираж» сделает вертикальные клипы 9:16 с субтитрами, музыкой, логотипом и обложкой. Каждый клип сразу ляжет в черновики.",
    points: ["Распознавание речи прямо в браузере", "3 стиля субтитров", "Логотип проекта на всех клипах"],
  },
  {
    icon: IconCheck,
    eyebrow: "Клиенты и команда",
    title: "Согласование без переписки",
    text: "Отдельный проект на каждого клиента. Клиент одобряет посты по ссылке без регистрации, неодобренное не выйдет. Редактор готовит посты, наблюдатель только смотрит.",
    points: ["Уведомления о решении клиента в Telegram", "Роли: владелец, редактор, наблюдатель", "Приглашения по ссылке"],
  },
  {
    icon: IconChart,
    eyebrow: "Аналитика",
    title: "Видно, что заходит",
    text: "Просмотры, реакции и пересылки каждого поста, средний охват и вовлечённость — и подсказка, в какое время ваши посты смотрят лучше всего.",
    points: ["Telegram, Instagram и Threads", "Лучшее время для публикаций", "Сортировка постов по охвату"],
  },
];

const faq = [
  { q: "Это правда бесплатно?", a: "Да. Тариф «Старт» бесплатный навсегда: 1 проект, 3 канала, 30 постов и 3 клипа в месяц. Карта не нужна." },
  { q: "Клиенту нужно регистрироваться, чтобы согласовать пост?", a: "Нет. Вы отправляете ему ссылку — он видит посты так, как они выйдут, и нажимает «Одобрить» или «Нужны правки». Вам сразу приходит уведомление в Telegram." },
  { q: "Куда уходят мои видео в видеостудии?", a: "Никуда, пока вы не нажмёте «Создать клип»: нарезка, субтитры и музыка обрабатываются прямо в вашем браузере. На сервер загружается только готовый клип." },
  { q: "Почему в VK уходит только текст?", a: "VK сейчас разрешает сторонним сервисам публиковать фото и видео только с расширенными правами, которые новым приложениям не выдаёт. Текст и ссылки работают уже сейчас." },
  { q: "Нужно ли давать пароль от соцсетей?", a: "Нет. В Telegram вы добавляете нашего бота администратором канала, в Instagram и Threads подключаетесь через официальный API Meta. Пароли «Тираж» не видит." },
];

export default function Home() {
  return (
    <div className="flex flex-1 flex-col overflow-x-hidden">
      <header className="relative z-20 mx-auto flex w-full max-w-7xl items-center justify-between px-5 py-5">
        <span className="flex items-center gap-2 text-xl font-extrabold tracking-tight"><Logo />Тираж</span>
        <nav className="flex items-center gap-5 text-sm">
          <a href="#features" className="hidden text-muted hover:text-foreground sm:inline">Возможности</a>
          <a href="#pricing" className="hidden text-muted hover:text-foreground sm:inline">Тарифы</a>
          <Link href="/login" className="font-medium hover:text-accent">Войти</Link>
          <Link href="/signup" className="btn-primary">Начать бесплатно</Link>
        </nav>
      </header>

      <main className="flex-1">
        {/* Первый экран: город уходит под заголовок и растворяется в фоне */}
        <section className="relative mx-auto grid w-full max-w-7xl items-center px-5 lg:min-h-[680px] lg:grid-cols-[0.8fr_1.2fr]">
          <div className="relative h-[420px] sm:h-[520px] lg:absolute lg:inset-y-0 lg:right-[-12%] lg:h-full lg:w-[80%]">
            <HeroScene />
          </div>
          <div className="relative z-10 pb-10 lg:py-16">
            {/* Мягкая подложка: заголовок читается поверх домиков */}
            <div className="pointer-events-none absolute -inset-x-16 -inset-y-10 -z-10 hidden rounded-full bg-[#f2f1ed]/85 blur-2xl lg:block" />
            <span className="inline-flex items-center gap-2 rounded-full border border-accent/30 bg-accent-soft px-3 py-1.5 text-xs font-semibold uppercase tracking-widest text-accent">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" style={{ boxShadow: "0 0 8px var(--accent)" }} />
              Для SMM, маркетологов и блогеров
            </span>
            <h1 className="mt-5 text-5xl font-extrabold leading-[1.02] tracking-tight sm:text-6xl">
              Один пост —{" "}
              <span className="bg-gradient-to-r from-[#ff5a1f] to-[#ffa142] bg-clip-text text-transparent">тиражом</span>{" "}
              во все соцсети
            </h1>
            <p className="mt-6 max-w-md text-lg text-muted">
              Пишите один раз — «Тираж» разносит пост по Telegram, Instagram, Threads и VK. Клипы с субтитрами, согласование с клиентом и аналитика — в одном окне.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/signup" className="btn-primary px-6 py-3 text-base">Попробовать бесплатно</Link>
              <a href="#features" className="btn-secondary px-6 py-3 text-base">Как это работает</a>
            </div>
            <p className="mt-4 text-sm text-muted">Бесплатный тариф навсегда · без карты · на русском</p>
          </div>
        </section>

        {/* Плитки возможностей */}
        <section className="relative z-10 mx-auto grid w-full max-w-7xl grid-cols-2 gap-3 px-5 pb-6 sm:grid-cols-3 lg:grid-cols-6">
          {tiles.map((t) => (
            <a key={t.title} href="#features" className="card group flex items-center gap-3 p-4 transition hover:-translate-y-1 hover:shadow-[0_18px_40px_-18px_rgba(255,90,31,0.6)]">
              <span className="neon-tile transition group-hover:scale-105"><t.icon /></span>
              <span>
                <b className="block text-sm">{t.title}</b>
                <small className="text-xs text-muted">{t.text}</small>
              </span>
            </a>
          ))}
        </section>

        {/* Площадки */}
        <section className="mx-auto flex w-full max-w-7xl flex-wrap items-center gap-2 px-5 py-8">
          <span className="mr-2 text-sm font-medium">Площадки:</span>
          {networks.map((n) => (
            <span
              key={n.name}
              className={`rounded-full border px-3 py-1 text-sm ${n.status === "готово" ? "border-accent/40 bg-accent-soft font-medium" : "border-border bg-white/60 text-muted"}`}
            >
              {n.name}
              {n.status !== "готово" && <span className="text-xs"> · {n.status}</span>}
            </span>
          ))}
        </section>

        {/* Возможности */}
        <section id="features" className="mx-auto grid w-full max-w-7xl scroll-mt-8 gap-5 px-5 py-14 md:grid-cols-2">
          {features.map((f) => (
            <article key={f.title} className="card relative overflow-hidden p-7">
              <span className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-accent opacity-[0.08] blur-3xl" />
              <div className="flex items-center gap-3">
                <span className="neon-tile"><f.icon /></span>
                <p className="text-sm font-semibold uppercase tracking-widest text-accent">{f.eyebrow}</p>
              </div>
              <h2 className="mt-5 text-2xl font-bold tracking-tight">{f.title}</h2>
              <p className="mt-3 text-muted">{f.text}</p>
              <ul className="mt-5 space-y-2 text-sm">
                {f.points.map((p) => (
                  <li key={p} className="flex gap-2"><span className="text-accent">✓</span>{p}</li>
                ))}
              </ul>
            </article>
          ))}
        </section>

        {/* Тарифы */}
        <section id="pricing" className="mx-auto w-full max-w-7xl scroll-mt-8 px-5 py-14">
          <h2 className="text-3xl font-bold tracking-tight">Тарифы</h2>
          <p className="mt-2 text-muted">Начните бесплатно — платные тарифы понадобятся, когда клиентов станет больше.</p>
          <div className="mt-10 grid gap-5 lg:grid-cols-3">
            {PLANS.map((p) => (
              <div
                key={p.id}
                className={`card relative flex flex-col p-7 ${p.id === "pro" ? "lg:-translate-y-2" : ""}`}
                style={p.id === "pro" ? { boxShadow: "0 0 0 1.5px rgba(255,90,31,0.6), 0 30px 70px -30px rgba(255,90,31,0.7)" } : undefined}
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold">{p.name}</h3>
                  {p.id === "pro" && <span className="rounded-full px-2.5 py-0.5 text-xs font-semibold text-white" style={{ background: "linear-gradient(135deg,#ff5a1f,#ff3d12)", boxShadow: "0 0 12px rgba(255,90,31,0.7)" }}>Популярный</span>}
                </div>
                <p className="mt-1 text-sm text-muted">{p.tagline}</p>
                <p className="mt-6">
                  {p.priceByn === 0 ? (
                    <span className="text-4xl font-extrabold">Бесплатно</span>
                  ) : (
                    <>
                      <span className="text-4xl font-extrabold">{p.priceByn} BYN</span>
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
                  {p.extras.map((e) => <Li key={e}>{e}</Li>)}
                </ul>
                <Link href="/signup" className={`mt-7 ${p.id === "pro" ? "btn-primary" : "btn-secondary"}`}>
                  {p.priceByn === 0 ? "Начать бесплатно" : "Попробовать"}
                </Link>
              </div>
            ))}
          </div>
          <p className="mt-4 text-xs text-muted">Пока сервис в тестовом запуске, все возможности доступны бесплатно.</p>
        </section>

        {/* Вопросы */}
        <section className="mx-auto w-full max-w-3xl px-5 py-14">
          <h2 className="text-3xl font-bold tracking-tight">Вопросы и ответы</h2>
          <div className="card mt-8 divide-y divide-border">
            {faq.map((f) => (
              <details key={f.q} className="group p-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                  {f.q}
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent transition group-open:rotate-45">+</span>
                </summary>
                <p className="mt-3 text-sm text-muted">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Финальный призыв: тёмная плита с бегущими неоновыми линиями */}
        <section className="mx-auto w-full max-w-7xl px-5 pb-20">
          <div className="relative overflow-hidden rounded-3xl bg-[#141416] px-6 py-14 text-center text-white sm:px-12">
            <svg className="pointer-events-none absolute inset-0 h-full w-full" preserveAspectRatio="none" viewBox="0 0 800 300" aria-hidden>
              {[60, 150, 240].map((y, i) => (
                <path key={y} d={`M-20 ${y} C 200 ${y - 60}, 600 ${y + 60}, 820 ${y}`} fill="none" stroke="#ff5a1f" strokeWidth="2" strokeDasharray="60 340" className="cta-flow" style={{ animationDelay: `${i * -1.3}s`, filter: "drop-shadow(0 0 6px #ff5a1f)" }} />
              ))}
            </svg>
            <h2 className="relative text-3xl font-bold tracking-tight sm:text-4xl">Сэкономьте часы на публикациях</h2>
            <p className="relative mx-auto mt-3 max-w-xl text-white/70">Подключите канал за минуту и опубликуйте первый пост уже сегодня.</p>
            <Link href="/signup" className="btn-primary relative mt-8 px-6 py-3 text-base">Начать бесплатно</Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-2 px-5 py-6 text-sm text-muted">
          <span className="flex items-center gap-2"><Logo size={20} />© Тираж</span>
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
