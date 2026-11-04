"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef } from "react";
import type { AuthState } from "@/app/auth/actions";
import { Logo } from "@/components/logo";

type Props = {
  mode: "login" | "signup";
  action: (prev: AuthState, formData: FormData) => Promise<AuthState>;
  initialError?: string;
  next?: string;
};

export function AuthForm({ mode, action, initialError, next }: Props) {
  const [state, formAction, pending] = useActionState(action, initialError ? { error: initialError } : undefined);
  const isLogin = mode === "login";
  // Время открытия формы: слишком быстрая отправка — признак бота.
  const started = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (started.current) started.current.value = String(Date.now());
  }, []);

  return (
    <div className="auth-glow relative mx-auto w-full max-w-sm">
      <Link href="/" className="flex items-center gap-2 text-2xl font-extrabold tracking-tight"><Logo />Тираж</Link>
      <div className="card mt-6 p-6">
      <h1 className="text-xl font-semibold">{isLogin ? "Вход" : "Регистрация"}</h1>
      <p className="mt-1 text-sm text-muted">
        {isLogin ? "Публикуйте во все соцсети из одного окна." : "Бесплатно. Карта не нужна."}
      </p>

      {state?.message ? (
        <p className="mt-6 rounded-lg bg-accent-soft p-4 text-sm">{state.message}</p>
      ) : (
        <form action={formAction} className="mt-6 space-y-4">
          {next && <input type="hidden" name="next" value={next} />}
          {!isLogin && (
            <>
              <input ref={started} type="hidden" name="started" defaultValue="" />
              {/* Ловушка для ботов: человек это поле не видит и не заполняет. */}
              <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                <label>
                  Сайт
                  <input name="website" type="text" tabIndex={-1} autoComplete="off" defaultValue="" />
                </label>
              </div>
            </>
          )}
          <label className="block">
            <span className="text-sm font-medium">Email</span>
            <input name="email" type="email" required autoComplete="email" className="input mt-1" />
          </label>
          <label className="block">
            <span className="text-sm font-medium">Пароль</span>
            <input
              name="password"
              type="password"
              required
              minLength={isLogin ? undefined : 8}
              autoComplete={isLogin ? "current-password" : "new-password"}
              className="input mt-1"
            />
          </label>
          {state?.error && <p className="text-sm text-danger">{state.error}</p>}
          <button type="submit" disabled={pending} className="btn-primary w-full">
            {pending ? "Подождите…" : isLogin ? "Войти" : "Создать аккаунт"}
          </button>
        </form>
      )}

      </div>
      <p className="mt-6 text-center text-sm text-muted">
        {isLogin ? (
          <>Нет аккаунта? <Link href={next ? `/signup?next=${encodeURIComponent(next)}` : "/signup"} className="link">Зарегистрируйтесь</Link></>
        ) : (
          <>Уже есть аккаунт? <Link href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"} className="link">Войдите</Link></>
        )}
      </p>
    </div>
  );
}
