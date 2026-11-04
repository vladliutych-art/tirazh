"use client";

import { useRef, useSyncExternalStore } from "react";
import { useFormStatus } from "react-dom";

const noop = () => () => {};

// true только в браузере после загрузки скриптов (на сервере и до гидрации — false).
export function useHydrated() {
  return useSyncExternalStore(noop, () => true, () => false);
}

// Кнопка формы, которая сразу показывает, что нажатие принято.
export function SubmitButton({
  children,
  pendingText = "Подождите…",
  className = "btn-primary",
  confirmText,
}: {
  children: React.ReactNode;
  pendingText?: string;
  className?: string;
  /** Если задан — перед отправкой спросить подтверждение. */
  confirmText?: string;
}) {
  const { pending } = useFormStatus();
  const hydrated = useHydrated();
  const confirmed = useRef<HTMLInputElement>(null);
  // Пока страница не догрузилась, вопрос не появится, а форма ушла бы сразу — поэтому кнопку блокируем.
  const locked = !!confirmText && !hydrated;
  return (
    <>
      {/* Отметку «подтверждено» ставит только скрипт после «ОК» — сервер без неё опасное действие не выполнит. */}
      {confirmText && <input ref={confirmed} type="hidden" name="confirmed" defaultValue="" />}
      <button
        type="submit"
        disabled={pending || locked}
        aria-busy={pending}
        className={className}
        onClick={(e) => {
          if (!confirmText) return;
          if (!confirm(confirmText)) e.preventDefault();
          else if (confirmed.current) confirmed.current.value = "1";
        }}
      >
        {pending ? pendingText : children}
      </button>
    </>
  );
}
