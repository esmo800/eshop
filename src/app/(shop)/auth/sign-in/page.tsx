import { Suspense } from "react";
import type { Metadata } from "next";
import { AuthForm } from "@/components/account/auth-form";
import { Eyebrow } from "@/components/shop/section-heading";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <>
      <Eyebrow>Welcome back</Eyebrow>
      <h1 className="mt-3 font-heading text-4xl font-medium tracking-tight">Sign in</h1>
      <p className="mt-2 mb-8 text-sm text-muted-foreground">Track orders, keep your wishlist and pick up where you left off.</p>
      {/* AuthForm reads ?next=; the header reads cookies, so this renders on the server, not as a client-side gap. */}
      <Suspense>
        <AuthForm mode="sign-in" />
      </Suspense>
    </>
  );
}
