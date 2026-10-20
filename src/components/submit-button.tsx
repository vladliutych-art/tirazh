"use client";

import { useFormStatus } from "react-dom";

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
  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className={className}
      onClick={(e) => {
        if (confirmText && !confirm(confirmText)) e.preventDefault();
      }}
    >
      {pending ? pendingText : children}
    </button>
  );
}
