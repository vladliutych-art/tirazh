import { Montserrat } from "next/font/google";
import { Suspense } from "react";
import type { LogoSettings } from "./actions";
import { Studio } from "@/components/studio/studio";
import { MEDIA_BUCKET } from "@/lib/media";
import { canEdit, getCurrentProject } from "@/lib/projects";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Видеостудия — Тираж" };

// Шрифт субтитров: жирный, с кириллицей. Нужен только холсту, на странице не используется.
const montserrat = Montserrat({ subsets: ["latin", "cyrillic"], weight: ["800"] });

export default function StudioPage() {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Видеостудия</h1>
        <p className="mt-1 text-sm text-muted">
          Нарежьте из одного видео несколько вертикальных клипов с субтитрами, музыкой и логотипом — всё прямо в браузере.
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
  if (!canEdit(project.role)) {
    return <p className="card p-6 text-sm text-muted">У вас роль «Наблюдатель» в этом проекте — видеостудия недоступна.</p>;
  }
  const [{ data: claims }, { data: logoRow }] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.from("projects").select("logo_path, logo_settings").eq("id", project.id).single(),
  ]);

  let logo: { url: string; path: string; settings: LogoSettings } | null = null;
  if (logoRow?.logo_path) {
    const { data } = await createAdminClient().storage.from(MEDIA_BUCKET).createSignedUrl(logoRow.logo_path, 60 * 60 * 6);
    if (data) logo = { url: data.signedUrl, path: logoRow.logo_path, settings: logoRow.logo_settings as LogoSettings };
  }

  return (
    <>
      {/* Подключает шрифт субтитров к странице, чтобы холст мог им рисовать. */}
      <span className={`${montserrat.className} pointer-events-none absolute opacity-0`} aria-hidden>Аа</span>
      <Studio
        key={project.id}
        userId={claims?.claims?.sub as string}
        project={project}
        logo={logo}
        fontFamily={montserrat.style.fontFamily}
      />
    </>
  );
}
