import Link from "next/link";
import { Logo } from "@/components/logo";

export const metadata = { title: "Страница не найдена — Тираж" };

// Несуществующий адрес (и закрытые разделы вроде /admin для обычных пользователей).
export default function NotFound() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="card w-full max-w-md space-y-4 p-6 text-center">
        <Link href="/" className="inline-flex items-center gap-2 text-lg font-extrabold tracking-tight"><Logo />Тираж</Link>
        <h1 className="text-xl font-semibold">Такой страницы нет</h1>
        <p className="text-sm text-muted">Возможно, ссылка устарела или в адресе опечатка.</p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link href="/app" className="btn-primary">В кабинет</Link>
          <Link href="/" className="btn-secondary">На главную</Link>
        </div>
      </div>
    </main>
  );
}
