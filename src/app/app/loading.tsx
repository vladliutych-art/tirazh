// Заглушка, пока раздел кабинета загружается: серые блоки на месте заголовка и содержимого.
export default function AppLoading() {
  return (
    <div className="space-y-6" aria-busy aria-label="Загрузка">
      <div className="space-y-2">
        <div className="h-7 w-48 animate-pulse rounded-lg bg-foreground/10" />
        <div className="h-4 w-72 max-w-full animate-pulse rounded-lg bg-foreground/5" />
      </div>
      <div className="card h-48 animate-pulse" />
      <div className="card h-32 animate-pulse" />
    </div>
  );
}
