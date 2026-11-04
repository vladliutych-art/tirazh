import { toTelegramHtml } from "@/lib/formatting";

// Текст поста с оформлением, как его увидят в Telegram: жирный, курсив, спойлер, ссылки.
// toTelegramHtml сначала экранирует весь текст, поэтому вставлять результат безопасно.
export function PostText({ text, className }: { text: string; className?: string }) {
  return <p className={`post-text whitespace-pre-line ${className ?? ""}`} dangerouslySetInnerHTML={{ __html: toTelegramHtml(text) }} />;
}
