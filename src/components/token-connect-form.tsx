"use client";

import { useActionState } from "react";
import type { TokenConnectState } from "@/app/app/accounts/actions";

// Подключение аккаунта по токену доступа (Instagram, Threads).
export function TokenConnectForm({
  action,
  label,
  placeholder,
  button,
}: {
  action: (prev: TokenConnectState, formData: FormData) => Promise<TokenConnectState>;
  label: string;
  placeholder: string;
  button: string;
}) {
  const [state, formAction, pending] = useActionState<TokenConnectState, FormData>(action, undefined);
  return (
    <form action={formAction} className="mt-5 space-y-3">
      <label className="block">
        <span className="text-sm font-medium">{label}</span>
        <input name="token" type="password" required autoComplete="off" placeholder={placeholder} className="input mt-1 font-mono" />
      </label>
      {state?.error && <p className="text-sm text-danger">{state.error}</p>}
      {state?.ok && <p className="text-sm text-success">{state.ok}</p>}
      <button type="submit" disabled={pending} className="btn-primary">
        {pending ? "Проверяем токен…" : button}
      </button>
    </form>
  );
}
