// Знак «Тиража»: тёмный квадрат со светящимся ядром — как здание в 3D-сцене.
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-lg bg-foreground"
      style={{ width: size, height: size, boxShadow: "0 0 0 3px rgba(255,90,31,0.18)" }}
    >
      <span className="rounded-full bg-accent" style={{ width: size * 0.36, height: size * 0.36, boxShadow: "0 0 10px 2px rgba(255,90,31,0.9)" }} />
    </span>
  );
}
