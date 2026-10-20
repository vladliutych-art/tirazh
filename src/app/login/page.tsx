import { Suspense } from "react";
import { AuthForm } from "@/components/auth-form";
import { login } from "@/app/auth/actions";

export const metadata = { title: "Вход — Тираж" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="flex flex-1 items-center px-4 py-16">
      <Suspense fallback={<AuthForm mode="login" action={login} />}>
        <LoginForm searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function LoginForm({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const { error } = await searchParams;
  return (
    <AuthForm
      mode="login"
      action={login}
      initialError={error === "confirm" ? "Ссылка подтверждения устарела. Войдите или зарегистрируйтесь снова." : undefined}
    />
  );
}
