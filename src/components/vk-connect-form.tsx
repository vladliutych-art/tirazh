"use client";

import { useActionState } from "react";
import { connectVk, type VkConnectState } from "@/app/app/accounts/actions";

export function VkConnectForm() {
  const [state, action, pending] = useActionState<VkConnectState, FormData>(connectVk, undefined);
  return (
    <form action={action} className="mt-5 space-y-3">
      <label className="block">
        <span className="text-sm font-medium">Ключ доступа сообщества</span>
        <input
          name="token"
          type="password"
          required
          autoComplete="off"
          placeholder="vk1.a.…"
          className="input mt-1 font-mono"
        />
      </label>
      {state?.error && <p className="text-sm text-danger">{state.error}</p>}
      {state?.ok && <p className="text-sm text-success">{state.ok}</p>}
      <button type="submit" disabled={pending} className="btn-primary">
        {pending ? "Проверяем ключ…" : "Подключить группу"}
      </button>
    </form>
  );
}
