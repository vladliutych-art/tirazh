"use client";

import { useActionState } from "react";

// Ответ серверного действия: при ошибке — текст для пользователя, при успехе — ничего.
export type ActionState = { error?: string } | undefined;

// Форма для действия-кнопки: если сервер вернул ошибку, показывает её красной строкой рядом с кнопкой.
export function ActionForm({
  action,
  className,
  children,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  className?: string;
  children: React.ReactNode;
}) {
  const [state, formAction] = useActionState(action, undefined);
  return (
    <form action={formAction} className={className}>
      {children}
      {state?.error && (
        <span role="alert" className="basis-full text-xs text-danger">
          {state.error}
        </span>
      )}
    </form>
  );
}
