"use client";

// Сбой всего сайта (в том числе корневого макета): своих стилей тут нет, поэтому всё встроено.
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="ru">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", background: "#f2f1ed", color: "#141416", fontFamily: "system-ui, sans-serif" }}>
        <title>Ошибка — Тираж</title>
        <div style={{ maxWidth: 360, padding: 24, textAlign: "center" }}>
          <h1 style={{ fontSize: 22, margin: "0 0 8px" }}>Что-то пошло не так</h1>
          <p style={{ color: "#6b6b72", fontSize: 14, margin: "0 0 20px" }}>Сайт не загрузился. Попробуйте ещё раз через минуту.</p>
          <button
            type="button"
            onClick={() => retry()}
            style={{ border: 0, borderRadius: 12, padding: "10px 18px", fontWeight: 600, color: "#fff", background: "#ff5a1f", cursor: "pointer" }}
          >
            Попробовать ещё раз
          </button>
        </div>
      </body>
    </html>
  );
}
