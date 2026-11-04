import { Suspense } from "react";
import { SubmitButton } from "@/components/submit-button";
import { TokenConnectForm } from "@/components/token-connect-form";
import { VkConnectForm } from "@/components/vk-connect-form";
import { MoveAccount } from "@/components/move-account";
import { getProjects } from "@/lib/projects";
import { createClient } from "@/lib/supabase/server";
import { botUsername } from "@/lib/telegram";
import { connectInstagram, connectTelegram, connectThreads, removeAccount } from "./actions";

export const metadata = { title: "Аккаунты — Тираж" };

const platformNames: Record<string, string> = { telegram: "Telegram", vk: "VK", instagram: "Instagram", threads: "Threads" };

export default function AccountsPage() {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Аккаунты</h1>
        <p className="mt-1 text-sm text-muted">Каналы и группы, куда «Тираж» публикует ваши посты.</p>
      </div>
      <Suspense fallback={<p className="text-sm text-muted">Загрузка…</p>}>
        <AccountsContent />
      </Suspense>
    </div>
  );
}

async function AccountsContent() {
  const supabase = await createClient();
  const { current, projects } = await getProjects();
  const [{ data: accounts }, { data: link }] = await Promise.all([
    supabase
      .from("social_accounts")
      .select("id, platform, title, username, is_active, inactive_reason")
      .eq("project_id", current.id)
      .order("created_at", { ascending: true }),
    supabase.from("telegram_links").select("tg_username").maybeSingle(),
  ]);

  return (
    <div className="space-y-8">
      <section className="card divide-y divide-border">
        {accounts?.length ? (
          accounts.map((a) => (
            <div key={a.id} className="flex items-center gap-4 p-4">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{a.title}</p>
                <p className="text-sm text-muted">
                  {platformNames[a.platform] ?? a.platform}
                  {a.username ? ` · @${a.username}` : ""}
                  {!a.is_active && (
                    <span className="font-medium text-danger">
                      {a.inactive_reason === "token"
                        ? " · доступ истёк: вставьте новый токен ниже, чтобы подключить заново"
                        : " · нет доступа, проверьте права бота"}
                    </span>
                  )}
                </p>
              </div>
              {current.role === "owner" && projects.filter((x) => x.role === "owner").length > 1 && <MoveAccount accountId={a.id} projects={projects.filter((x) => x.role === "owner")} currentId={current.id} />}
              {current.role === "owner" && <form action={removeAccount}>
                <input type="hidden" name="id" value={a.id} />
                <SubmitButton pendingText="Отключаем…" className="text-sm text-muted hover:text-danger disabled:opacity-60">Отключить</SubmitButton>
              </form>}
            </div>
          ))
        ) : (
          <p className="p-6 text-sm text-muted">В проекте «{current.name}» пока ничего не подключено.</p>
        )}
      </section>

      {current.role !== "owner" ? (
        <p className="card p-4 text-sm text-muted">Подключать и отключать каналы может только владелец проекта.</p>
      ) : (<>
      <section className="card p-6">
        <h2 className="font-semibold">Telegram</h2>
        {link ? (
          <p className="mt-1 text-sm text-success">Telegram привязан{link.tg_username ? ` (@${link.tg_username})` : ""}.</p>
        ) : null}
        <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm text-muted">
          <li>Нажмите «Подключить Telegram» и запустите бота — он привяжет ваш Telegram к «Тиражу».</li>
          <li>
            Добавьте <span className="font-medium text-foreground">@{botUsername()}</span> администратором в канал или группу
            с правом «Публикация сообщений».
          </li>
          <li>Канал появится в списке выше. Если бот уже был в канале — перешлите ему любое сообщение оттуда.</li>
        </ol>
        <form action={connectTelegram} className="mt-5">
          <SubmitButton pendingText="Открываем Telegram…">{link ? "Привязать заново" : "Подключить Telegram"}</SubmitButton>
        </form>
      </section>

      <section className="card p-6">
        <h2 className="font-semibold">VK</h2>
        <p className="mt-1 text-sm text-muted">Группы и паблики, где вы администратор.</p>
        <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm text-muted">
          <li>Откройте группу → <span className="text-foreground">Управление → Дополнительно → Работа с API</span>.</li>
          <li>
            «Ключи доступа» → «Создать ключ». Отметьте права: <span className="text-foreground">управление сообществом, фотографии, стена, документы</span>.
          </li>
          <li>Скопируйте ключ и вставьте его ниже. Он хранится в зашифрованном виде и даёт доступ только к этой группе.</li>
        </ol>
        <VkConnectForm />
      </section>

      <section className="card p-6">
        <h2 className="font-semibold">Instagram</h2>
        <p className="mt-1 text-sm text-muted">Профессиональный аккаунт («Автор» или «Бизнес»). Публикуются фото, карусели и Reels.</p>
        <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm text-muted">
          <li>В кабинете Meta откройте приложение → <span className="text-foreground">Instagram → API setup with Instagram login</span>.</li>
          <li>В «Generate access tokens» добавьте свой аккаунт и нажмите <span className="text-foreground">Generate token</span>.</li>
          <li>Скопируйте токен и вставьте ниже. Он хранится в зашифрованном виде и продлевается автоматически.</li>
        </ol>
        <TokenConnectForm action={connectInstagram} label="Токен доступа Instagram" placeholder="IG…" button="Подключить Instagram" />
      </section>

      <section className="card p-6">
        <h2 className="font-semibold">Threads</h2>
        <p className="mt-1 text-sm text-muted">Текст до 500 символов, фото, видео и карусели.</p>
        <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm text-muted">
          <li>В кабинете Meta откройте приложение → сценарий <span className="text-foreground">«Доступ к Threads API»</span>.</li>
          <li>Добавьте свой профиль Threads тестировщиком и примите приглашение в настройках Threads.</li>
          <li>Сгенерируйте токен (<span className="text-foreground">User Token Generator</span>) и вставьте ниже.</li>
        </ol>
        <TokenConnectForm action={connectThreads} label="Токен доступа Threads" placeholder="TH…" button="Подключить Threads" />
      </section>
      </>)}
    </div>
  );
}
