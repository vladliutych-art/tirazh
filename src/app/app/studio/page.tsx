import { Montserrat } from "next/font/google";
import { Suspense } from "react";
import { Studio } from "@/components/studio/studio";
import { getCurrentProject } from "@/lib/projects";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Видеостудия — Тираж" };

// Шрифт субтитров: жирный, с кириллицей.
const montserrat = Montserrat({ subsets: ["latin", "cyrillic"], weight: ["800"] });

export default function StudioPage() {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Видеостудия</h1>
        <p className="mt-1 text-sm text-muted">
          Вырежьте отрезок, сделайте вертикальный клип с субтитрами и опубликуйте — всё прямо в браузере.
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-muted">Загрузка…</p>}>
        <StudioContent />
      </Suspense>
    </div>
  );
}

async function StudioContent() {
  const supabase = await createClient();
  const project = await getCurrentProject();
  const [{ data: claims }, { data: accounts }] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.from("social_accounts").select("id, title, platform").eq("project_id", project.id).eq("is_active", true).order("created_at"),
  ]);
  return (
    <div className={montserrat.className}>
      <div className="font-sans">
        <Studio accounts={accounts ?? []} userId={claims?.claims?.sub as string} project={project} fontFamily={montserrat.style.fontFamily} />
      </div>
    </div>
  );
}
