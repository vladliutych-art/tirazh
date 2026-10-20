"use server";

import { revalidatePath } from "next/cache";
import { MEDIA_BUCKET } from "@/lib/media";
import { canEdit, getRole } from "@/lib/projects";
import { createAdminClient } from "@/lib/supabase/admin";
import { getUserId } from "@/lib/supabase/server";

export type LogoSettings = { corner: "tl" | "tr" | "bl" | "br"; size: number; opacity: number };

function clampSettings(s: LogoSettings): LogoSettings {
  return {
    corner: ["tl", "tr", "bl", "br"].includes(s.corner) ? s.corner : "tr",
    size: Math.min(0.4, Math.max(0.08, Number(s.size) || 0.18)),
    opacity: Math.min(1, Math.max(0.2, Number(s.opacity) || 0.9)),
  };
}

// Логотип проекта: файл уже загружен браузером в личную папку, здесь — только запись в проект.
export async function saveProjectLogo(projectId: string, path: string | null, settings: LogoSettings) {
  const userId = await getUserId();
  if (!userId) return { error: "Сессия истекла" };

  const role = await getRole(projectId);
  if (!role || !canEdit(role)) return { error: "Нет прав менять логотип проекта" };

  const db = createAdminClient();
  const { data: old } = await db.from("projects").select("logo_path").eq("id", projectId).maybeSingle();
  if (!old) return { error: "Проект не найден" };
  // Новый файл — только из своей папки; текущий логотип проекта мог загрузить другой участник.
  if (path && path !== old.logo_path && (!path.startsWith(`${userId}/`) || path.includes(".."))) return { error: "Неверный файл" };

  const { error } = await db
    .from("projects")
    .update({ logo_path: path, logo_settings: clampSettings(settings) })
    .eq("id", projectId);
  if (error) return { error: "Не удалось сохранить логотип" };
  if (old.logo_path && old.logo_path !== path) await db.storage.from(MEDIA_BUCKET).remove([old.logo_path]);
  revalidatePath("/app/studio");
  return {};
}
