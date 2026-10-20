import { AuthForm } from "@/components/auth-form";
import { signup } from "@/app/auth/actions";

export const metadata = { title: "Регистрация — Тираж" };

export default function SignupPage() {
  return (
    <main className="flex flex-1 items-center px-4 py-16">
      <AuthForm mode="signup" action={signup} />
    </main>
  );
}
