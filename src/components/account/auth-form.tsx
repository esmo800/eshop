"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { isAuthError } from "@neon/auth/next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth/client";

// method="post" so that even a no-JS submit never puts credentials in the URL.

const MESSAGES: Record<string, string> = {
  invalid_credentials: "Wrong email or password.",
  user_already_exists: "An account with this email already exists. Sign in instead.",
  weak_password: "Choose a stronger password (at least 8 characters).",
  // Raw Better Auth codes (the SDK keeps them on `error.error.code`).
  INVALID_OTP: "That code isn’t right. Check the email and try again.",
  OTP_EXPIRED: "That code has expired. Send a new one.",
  TOO_MANY_ATTEMPTS: "Too many tries with that code. Send a new one.",
};

function errorMessage(error: unknown) {
  if (isAuthError(error)) {
    const raw = (error as { error?: { code?: string } }).error?.code;
    return MESSAGES[error.code ?? ""] ?? MESSAGES[raw ?? ""] ?? error.message;
  }
  return "Something went wrong. Please try again.";
}

// Google sign-in is finished by proxy.ts, which matches any path that carries Neon's session verifier.
const AFTER_AUTH = "/account";

/** `?next=` from the URL, if it's a path on this site (`//host` and `/\host` would leave it). */
const safeNext = (next: string | null) => (next && /^\/(?![/\\])/.test(next) ? next : null);

export function AuthForm({ mode }: { mode: "sign-in" | "sign-up" }) {
  const signUp = mode === "sign-up";
  const next = safeNext(useSearchParams().get("next"));
  const afterAuth = next ?? AFTER_AUTH;
  const [pending, setPending] = useState<"google" | "email" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(kind: "google" | "email", action: () => Promise<unknown>) {
    setPending(kind);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(errorMessage(e));
      setPending(null);
    }
  }

  function google() {
    // Navigates to Google; on success we come back to afterAuth.
    run("google", () => authClient.signIn.social({ provider: "google", callbackURL: new URL(afterAuth, location.href).href }));
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email"));
    const password = String(form.get("password"));
    run("email", async () => {
      if (signUp) await authClient.signUp.email({ name: String(form.get("name")), email, password });
      else await authClient.signIn.email({ email, password });
      // Full load on purpose: the client router may hold a pre-sign-in /account (the proxy's redirect to sign-in).
      location.assign(afterAuth);
    });
  }

  const switchTo = signUp ? "/auth/sign-in" : "/auth/sign-up";
  return (
    <div className="space-y-6">
      <Button
        type="button"
        variant="outline"
        className="h-12 w-full rounded-full"
        disabled={pending !== null}
        onClick={google}
      >
        <GoogleIcon />
        {pending === "google" ? "Redirecting to Google…" : "Continue with Google"}
      </Button>

      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        or with email
        <span className="h-px flex-1 bg-border" />
      </div>

      <form method="post" className="space-y-4" onSubmit={submit}>
        {signUp && (
          <div className="space-y-2">
            <Label htmlFor="name">Full name</Label>
            <Input id="name" name="name" autoComplete="name" required className="h-11" />
          </div>
        )}
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required className="h-11" />
        </div>
        <div className="space-y-2">
          <div className="flex items-baseline justify-between">
            <Label htmlFor="password">Password</Label>
            {!signUp && (
              <Link
                href="/auth/forgot-password"
                className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                Forgot password?
              </Link>
            )}
          </div>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete={signUp ? "new-password" : "current-password"}
            minLength={signUp ? 8 : undefined}
            required
            className="h-11"
          />
          {signUp && <p className="text-xs text-muted-foreground">At least 8 characters.</p>}
        </div>
        {error && (
          <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" className="h-12 w-full rounded-full" disabled={pending !== null}>
          {pending === "email" ? (signUp ? "Creating account…" : "Signing in…") : signUp ? "Create account" : "Sign in"}
        </Button>
      </form>

      <p className="text-center text-sm text-muted-foreground">
        {signUp ? "Already have an account? " : "New to Maison? "}
        <Link
          href={next ? `${switchTo}?next=${encodeURIComponent(next)}` : switchTo}
          className="font-medium text-foreground underline underline-offset-4"
        >
          {signUp ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </div>
  );
}

// Reset by emailed code (Email OTP): works on Neon's shared sender, unlike reset links, which need custom SMTP.
export function ForgotPasswordForm() {
  const [email, setEmail] = useState<string | null>(null); // set once a code has been sent
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>) {
    setPending(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(errorMessage(e));
    }
    setPending(false);
  }

  const sendCode = (to: string) =>
    run(async () => {
      await authClient.forgetPassword.emailOtp({ email: to });
      setEmail(to);
      toast(`We sent a code to ${to}`);
    });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    if (!email) return sendCode(String(form.get("email")));
    const otp = String(form.get("otp")).trim();
    const password = String(form.get("password"));
    run(async () => {
      await authClient.emailOtp.resetPassword({ email, otp, password });
      await authClient.signIn.email({ email, password });
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      location.assign(AFTER_AUTH);
    });
  }

  return (
    <form method="post" className="space-y-4" onSubmit={submit}>
      {!email ? (
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required className="h-11" />
        </div>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Enter the code we emailed to <span className="font-medium text-foreground">{email}</span> and choose a new password.
          </p>
          <div className="space-y-2">
            <Label htmlFor="otp">Code</Label>
            <Input id="otp" name="otp" inputMode="numeric" autoComplete="one-time-code" required className="h-11 tracking-widest" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">New password</Label>
            <Input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required className="h-11" />
            <p className="text-xs text-muted-foreground">At least 8 characters.</p>
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" className="h-12 w-full rounded-full" disabled={pending}>
        {!email ? (pending ? "Sending code…" : "Send reset code") : pending ? "Updating…" : "Reset password"}
      </Button>
      <p className="flex justify-center gap-4 text-sm text-muted-foreground">
        {email ? (
          <>
            <button type="button" disabled={pending} className="underline underline-offset-4 hover:text-foreground" onClick={() => sendCode(email)}>
              Resend code
            </button>
            <button type="button" disabled={pending} className="underline underline-offset-4 hover:text-foreground" onClick={() => { setEmail(null); setError(null); }}>
              Use another email
            </button>
          </>
        ) : (
          <Link href="/auth/sign-in" className="font-medium text-foreground underline underline-offset-4">
            Back to sign in
          </Link>
        )}
      </p>
    </form>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-4">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.56c2.08-1.92 3.28-4.74 3.28-8.09Z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.56-2.76c-.98.66-2.23 1.06-3.72 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z" />
      <path fill="#FBBC05" d="M5.84 14.11a6.6 6.6 0 0 1 0-4.22V7.05H2.18a11 11 0 0 0 0 9.9l3.66-2.84Z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15A10.95 10.95 0 0 0 12 1 11 11 0 0 0 2.18 7.05l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38Z" />
    </svg>
  );
}
