"use server";

import { revalidatePath } from "next/cache";
import { collectStats } from "@/lib/stats";
import { getUserId } from "@/lib/supabase/server";

// Ручное обновление статистики (обычно она обновляется сама раз в 15 минут).
export async function refreshStats() {
  if (!(await getUserId())) return;
  await collectStats();
  revalidatePath("/app/analytics");
}
