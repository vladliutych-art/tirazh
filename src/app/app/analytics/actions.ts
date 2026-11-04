"use server";

import { revalidatePath } from "next/cache";
import { getCurrentProject } from "@/lib/projects";
import { collectStats, lastStatsUpdate } from "@/lib/stats";
import { getUserId } from "@/lib/supabase/server";

// Ручное обновление нагружает API соцсетей, поэтому не чаще раза в 5 минут.
const COOLDOWN_MS = 5 * 60_000;

export type RefreshState = { error?: string } | undefined;

// Ручное обновление статистики текущего проекта (обычно она обновляется сама раз в 15 минут).
export async function refreshStats(_prev: RefreshState): Promise<RefreshState> {
  if (!(await getUserId())) return { error: "Сессия истекла, войдите снова." };
  const project = await getCurrentProject();
  const last = await lastStatsUpdate(project.id);
  const wait = last ? last.getTime() + COOLDOWN_MS - Date.now() : 0;
  if (wait > 0) return { error: `Статистика свежая, попробуйте через ${Math.ceil(wait / 60_000)} мин.` };
  await collectStats(project.id);
  revalidatePath("/app/analytics");
}
