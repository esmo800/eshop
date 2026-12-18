import { Suspense } from "react";
import type { Metadata } from "next";
import { AuthForm } from "@/components/account/auth-form";
import { Eyebrow } from "@/components/shop/section-heading";

export const metadata: Metadata = { title: "Create an account" };

export default function SignUpPage() {
  return (
    <>
      <Eyebrow>Join Maison</Eyebrow>
      <h1 className="mt-3 font-heading text-4xl font-medium tracking-tight">Create an account</h1>
      <p className="mt-2 mb-8 text-sm text-muted-foreground">Faster checkout, order tracking and a wishlist that follows you.</p>
      {/* AuthForm reads ?next=; the header reads cookies, so this renders on the server, not as a client-side gap. */}
      <Suspense>
        <AuthForm mode="sign-up" />
      </Suspense>
    </>
  );
}
