"use client";

import Link from "next/link";
import { useEffect } from "react";

// Сбой внутри кабинета: шапка и меню остаются, вместо раздела — понятное сообщение.
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="card mx-auto max-w-md space-y-4 p-6 text-center">
      <h1 className="text-xl font-semibold">Что-то пошло не так</h1>
      <p className="text-sm text-muted">Раздел не загрузился. Попробуйте ещё раз — обычно помогает.</p>
      <div className="flex flex-wrap justify-center gap-3">
        <button type="button" onClick={() => retry()} className="btn-primary">Попробовать ещё раз</button>
        <Link href="/app" className="btn-secondary">К публикациям</Link>
      </div>
    </div>
  );
}
