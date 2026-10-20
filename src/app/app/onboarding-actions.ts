"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";

export async function hideOnboarding() {
  (await cookies()).set("tirazh_onboarding_hidden", "1", { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/app");
}
