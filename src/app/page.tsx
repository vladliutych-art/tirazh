import Link from "next/link";

const networks = [
  { name: "Telegram", ready: true },
  { name: "VK", ready: false },
  { name: "YouTube Shorts", ready: false },
  { name: "Rutube", ready: false },
  { name: "Дзен", ready: false },
  { name: "ОК", ready: false },
  { name: "Instagram", ready: false },
  { name: "TikTok", ready: false },
];

const features = [
  { title: "Один пост — все соцсети", text: "Пишете один раз, «Тираж» публикует во все подключённые каналы и группы." },
  { title: "Без потери качества", text: "Фото и видео уходят в оригинале, альбомы остаются альбомами." },
  { title: "По расписанию", text: "Готовьте контент заранее — посты выйдут сами в нужное время." },
  { title: "Понятные ошибки", text: "Если площадка отказала, вы увидите, где и почему, а не просто «ошибка»." },
];

export default function Home() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-5">
        <span className="text-xl font-bold tracking-tight">Тираж</span>
        <nav className="flex items-center gap-3">
          <Link href="/login" className="text-sm font-medium hover:text-accent">Войти</Link>
          <Link href="/signup" className="btn-primary">Начать бесплатно</Link>
        </nav>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4">
        <section className="py-16 sm:py-24">
          <p className="text-sm font-semibold uppercase tracking-widest text-accent">Для SMM, маркетологов и блогеров</p>
          <h1 className="mt-4 max-w-3xl text-4xl font-bold leading-tight tracking-tight sm:text-6xl">
            Один пост — тиражом во все соцсети
          </h1>
          <p className="mt-6 max-w-2xl text-lg text-muted">
            Подключите каналы и группы, напишите пост и опубликуйте его везде за одно нажатие. Сейчас или по расписанию.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/signup" className="btn-primary px-6 py-3 text-base">Попробовать бесплатно</Link>
            <Link href="/login" className="btn-secondary px-6 py-3 text-base">У меня есть аккаунт</Link>
          </div>
        </section>

        <section className="grid gap-4 pb-16 sm:grid-cols-2">
          {features.map((f) => (
            <div key={f.title} className="card p-6">
              <h2 className="font-semibold">{f.title}</h2>
              <p className="mt-2 text-sm text-muted">{f.text}</p>
            </div>
          ))}
        </section>

        <section className="pb-24">
          <h2 className="text-lg font-semibold">Площадки</h2>
          <div className="mt-4 flex flex-wrap gap-2">
            {networks.map((n) => (
              <span
                key={n.name}
                className={`rounded-full border px-3 py-1 text-sm ${n.ready ? "border-accent bg-accent-soft font-medium" : "border-border text-muted"}`}
              >
                {n.name}{n.ready ? "" : " · скоро"}
              </span>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-border py-6 text-center text-sm text-muted">© Тираж</footer>
    </div>
  );
}
