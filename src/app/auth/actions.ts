"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type AuthState = { error?: string; message?: string } | undefined;

// Куда вернуть после входа: только внутренние пути сайта.
function nextPath(formData: FormData) {
  const next = String(formData.get("next") ?? "");
  return next.startsWith("/") && !next.startsWith("//") ? next : "/app";
}

function readCredentials(formData: FormData) {
  return {
    email: String(formData.get("email") ?? "").trim(),
    password: String(formData.get("password") ?? ""),
  };
}

export async function login(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const { email, password } = readCredentials(formData);
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    if (error.code === "email_not_confirmed") return { error: "Подтвердите email: мы отправили письмо со ссылкой." };
    return { error: "Неверный email или пароль." };
  }
  redirect(nextPath(formData));
}

// Одинаковый ответ для новой и уже занятой почты — чтобы по форме нельзя было проверять чужие адреса.
const SIGNUP_SENT =
  "Проверьте почту: мы отправили ссылку для подтверждения. Если письма нет — возможно, вы уже зарегистрированы: попробуйте войти.";

// Похоже на бота: заполнено скрытое поле-ловушка или форму отправили быстрее чем за 2 секунды.
function looksLikeBot(formData: FormData) {
  if (String(formData.get("website") ?? "")) return true;
  const started = Number(formData.get("started"));
  return !started || Date.now() - started < 2000;
}

export async function signup(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const { email, password } = readCredentials(formData);
  if (password.length < 8) return { error: "Пароль должен быть не короче 8 символов." };
  // Боту отвечаем как обычно, но аккаунт не создаём.
  if (looksLikeBot(formData)) return { message: SIGNUP_SENT };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${process.env.NEXT_PUBLIC_SITE_URL}/auth/confirm?next=${encodeURIComponent(nextPath(formData))}` },
  });
  if (error) {
    if (error.code === "user_already_exists") return { message: SIGNUP_SENT };
    if (error.code === "over_email_send_rate_limit") return { error: "Слишком много писем. Попробуйте через час." };
    return { error: "Не удалось зарегистрироваться. Попробуйте ещё раз." };
  }
  // Если подтверждение email выключено, сессия создаётся сразу.
  if (data.session) redirect(nextPath(formData));
  return { message: SIGNUP_SENT };
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
