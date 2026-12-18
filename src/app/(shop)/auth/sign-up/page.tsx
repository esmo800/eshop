import { Suspense } from "react";
import type { Metadata } from "next";
import { AuthForm } from "@/components/account/auth-form";
import { Eyebrow } from "@/components/shop/section-heading";

export const metadata: Metadata = { title: "Бүртгэл үүсгэх" };

export default function SignUpPage() {
  return (
    <>
      <Eyebrow>Maison-д нэгдэх</Eyebrow>
      <h1 className="mt-3 font-heading text-4xl font-medium tracking-tight">Бүртгэл үүсгэх</h1>
      <p className="mt-2 mb-8 text-sm text-muted-foreground">Хурдан худалдан авалт, захиалгын явц, хаанаас ч харагдах хадгалсан бараа.</p>
      {/* AuthForm reads ?next=; the header reads cookies, so this renders on the server, not as a client-side gap. */}
      <Suspense>
        <AuthForm mode="sign-up" />
      </Suspense>
    </>
  );
}
