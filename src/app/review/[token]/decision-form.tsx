"use client";

import { useActionState, useState } from "react";
import { decide, type ReviewState } from "./actions";

export function DecisionForm({ token, postId, status }: { token: string; postId: string; status: "pending" | "approved" | "changes" }) {
  const [state, action, pending] = useActionState<ReviewState, FormData>(decide, undefined);
  const [asking, setAsking] = useState(false);
  const current = state?.done ?? status;

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="post_id" value={postId} />

      {current === "approved" && !asking && <p className="font-medium text-success">✓ Вы одобрили этот пост</p>}
      {current === "changes" && !asking && <p className="font-medium text-danger">Вы попросили правки — ждём новую версию</p>}

      {asking ? (
        <div className="space-y-2">
          <textarea name="comment" rows={3} required autoFocus placeholder="Что поправить?" className="input" />
          <div className="flex flex-wrap gap-2">
            <button type="submit" name="decision" value="changes" disabled={pending} className="btn-primary">
              {pending ? "Отправляем…" : "Отправить правки"}
            </button>
            <button type="button" onClick={() => setAsking(false)} className="btn-secondary">Отмена</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {current !== "approved" && (
            <button type="submit" name="decision" value="approve" disabled={pending} className="btn-primary">
              {pending ? "Отправляем…" : "Одобрить"}
            </button>
          )}
          <button type="button" onClick={() => setAsking(true)} className="btn-secondary">
            {current === "approved" ? "Всё-таки нужны правки" : "Нужны правки"}
          </button>
        </div>
      )}
      {state?.error && <p className="text-sm text-danger">{state.error}</p>}
    </form>
  );
}
