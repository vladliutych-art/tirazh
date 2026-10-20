import { Suspense } from "react";
import { AuthForm } from "@/components/auth-form";
import { signup } from "@/app/auth/actions";

export const metadata = { title: "Регистрация — Тираж" };

export default function SignupPage({ searchParams }: PageProps<"/signup">) {
  return (
    <main className="flex flex-1 items-center px-4 py-16">
      <Suspense fallback={<AuthForm mode="signup" action={signup} />}>
        <SignupForm searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function SignupForm({ searchParams }: Pick<PageProps<"/signup">, "searchParams">) {
  const { next } = await searchParams;
  return <AuthForm mode="signup" action={signup} next={typeof next === "string" ? next : undefined} />;
}
