import type { Metadata } from "next";
import { Geist, Geist_Mono, Literata } from "next/font/google";
import { STORE_NAME } from "@/components/shop/logo";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

const sans = Geist({ variable: "--font-geist-sans", subsets: ["latin", "cyrillic"] });
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin", "cyrillic"] });
// Newsreader has no Cyrillic; Literata keeps the editorial serif (italic + optical size) for Mongolian headings.
const serif = Literata({ variable: "--font-serif", subsets: ["latin", "cyrillic"], style: ["normal", "italic"], axes: ["opsz"] });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"),
  title: { default: STORE_NAME, template: `%s · ${STORE_NAME}` },
  description: "Өдөр тутмын амьдралд зориулсан шилмэл тавилга, шавар эдлэл, нэхмэл, сүлжмэл. Үнэ ₮-өөр, QPay-ээр төлнө.",
  openGraph: { siteName: STORE_NAME, locale: "mn_MN", type: "website" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="mn" className={`${sans.variable} ${mono.variable} ${serif.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <TooltipProvider>{children}</TooltipProvider>
        <Toaster position="bottom-center" containerAriaLabel="Мэдэгдэл" />
      </body>
    </html>
  );
}
