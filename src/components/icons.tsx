// Линейные иконки для неоновых плиток (stroke = currentColor).
type P = { className?: string };
const base = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, viewBox: "0 0 24 24" };

export const IconSend = ({ className = "h-5 w-5" }: P) => (
  <svg {...base} className={className} aria-hidden><path d="M22 2 11 13" /><path d="m22 2-7 20-4-9-9-4 20-7z" /></svg>
);
export const IconFilm = ({ className = "h-5 w-5" }: P) => (
  <svg {...base} className={className} aria-hidden><rect x="3" y="3" width="18" height="18" rx="3" /><path d="M7 3v18M17 3v18M3 8h4M17 8h4M3 16h4M17 16h4" /></svg>
);
export const IconCalendar = ({ className = "h-5 w-5" }: P) => (
  <svg {...base} className={className} aria-hidden><rect x="3" y="4" width="18" height="17" rx="3" /><path d="M16 2v4M8 2v4M3 10h18M8 15h3" /></svg>
);
export const IconCheck = ({ className = "h-5 w-5" }: P) => (
  <svg {...base} className={className} aria-hidden><path d="M9 11l3 3 8-8" /><path d="M20 12v6a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3h9" /></svg>
);
export const IconChart = ({ className = "h-5 w-5" }: P) => (
  <svg {...base} className={className} aria-hidden><path d="M3 3v18h18" /><path d="M7 15l4-4 3 3 5-6" /></svg>
);
export const IconUsers = ({ className = "h-5 w-5" }: P) => (
  <svg {...base} className={className} aria-hidden><circle cx="9" cy="8" r="4" /><path d="M2 21a7 7 0 0 1 14 0M17 4a4 4 0 0 1 0 8M22 21a7 7 0 0 0-4-6.3" /></svg>
);
