import { LoginForm } from "@/components/LoginForm";
import { SiteHeader } from "@/components/SiteHeader";

export default function LoginPage() {
  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto grid min-h-[calc(100vh-4rem)] max-w-6xl items-center gap-12 px-5 py-16 sm:px-8 lg:grid-cols-2">
        <section>
          <p className="text-xs uppercase tracking-[0.22em] text-muted">
            Sign in
          </p>
          <h1 className="mt-6 font-display text-5xl leading-[1.1] text-ink">
            Continue to
            <br />
            the operations desk.
          </h1>
          <p className="mt-6 max-w-md text-base leading-7 text-muted">
            Sign in with email and password to open the dashboard mock. Real
            authentication will be wired to Supabase Auth later.
          </p>
        </section>
        <section className="rounded-card border border-black/[0.06] bg-white p-6 sm:p-8">
          <LoginForm />
        </section>
      </main>
    </div>
  );
}
