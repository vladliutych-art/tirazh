import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  // Сессия нужна только кабинету и страницам входа. Вебхуки и статика — мимо.
  matcher: ["/app/:path*", "/login", "/signup", "/auth/:path*", "/invite/:path*", "/admin/:path*"],
};
