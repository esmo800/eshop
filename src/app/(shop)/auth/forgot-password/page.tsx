import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/account/auth-form";
import { Eyebrow } from "@/components/shop/section-heading";

export const metadata: Metadata = { title: "Reset password" };

export default function ForgotPasswordPage() {
  return (
    <>
      <Eyebrow>Forgot password</Eyebrow>
      <h1 className="mt-3 font-heading text-4xl font-medium tracking-tight">Reset your password</h1>
      <p className="mt-2 mb-8 text-sm text-muted-foreground">We’ll email you a code to set a new one.</p>
      <ForgotPasswordForm />
    </>
  );
}
