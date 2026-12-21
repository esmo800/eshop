import "server-only";
import { z } from "zod";
import { mockPaymentsAllowed } from "./verifymn/mode";

// Validated once at server start (src/instrumentation.ts) and on first import, so a missing/invalid var fails
// loudly instead of at the first payment. Never log values from here.

const bool = z.enum(["true", "false"]).default("false").transform((v) => v === "true");

const schema = z
  .object({
    NEXT_PUBLIC_APP_URL: z.url(),
    DATABASE_URL: z.url(),
    DATABASE_URL_UNPOOLED: z.url().optional(), // migrations / seed only
    NEON_AUTH_BASE_URL: z.url(),
    NEON_AUTH_COOKIE_SECRET: z.string().min(32),
    NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT: z.url(),
    NEXT_PUBLIC_IMAGEKIT_PUBLIC_KEY: z.string().min(1),
    IMAGEKIT_PRIVATE_KEY: z.string().min(1),

    // Verify.MN (QPay + eBarimt). `mock` fakes invoices locally and is refused in production.
    VERIFY_MN_MODE: z.enum(["live", "mock"]).default("mock"),
    VERIFY_MN_API_KEY: z.string().startsWith("vrf_").optional(),
    VERIFY_MN_CALLBACK_SECRET: z.string().min(16).optional(),
    VERIFY_MN_CALLBACK_SECRET_PREVIOUS: z.string().min(16).optional(),
    EBARIMT_ENABLED: bool,
    CRON_SECRET: z.string().min(16),

    OPENAI_API_KEY: z.string().min(1),
    NEXT_PUBLIC_FINGERPRINT_PUBLIC_API_KEY: z.string().min(1),
    NEXT_PUBLIC_FINGERPRINT_REGION: z.enum(["us", "eu", "ap"]).default("us"),
    FINGERPRINT_SECRET_API_KEY: z.string().min(1),
    FINGERPRINT_RULESET_ID: z.string().min(1).optional(),
    RESEND_API_KEY: z.string().startsWith("re_"),
    EMAIL_FROM: z.string().min(1),
    ADMIN_ALERT_EMAIL: z.email(),
    SHOW_SAMPLE_CONTENT: bool, // fabricated testimonials/review summaries; keep false in production
  })
  .superRefine((e, ctx) => {
    if (e.VERIFY_MN_MODE === "live") {
      if (!e.VERIFY_MN_API_KEY) ctx.addIssue({ code: "custom", path: ["VERIFY_MN_API_KEY"], message: "required when VERIFY_MN_MODE=live" });
      if (!e.VERIFY_MN_CALLBACK_SECRET)
        ctx.addIssue({ code: "custom", path: ["VERIFY_MN_CALLBACK_SECRET"], message: "required when VERIFY_MN_MODE=live" });
    }
    if (e.VERIFY_MN_MODE !== "live" && !mockPaymentsAllowed())
      ctx.addIssue({ code: "custom", path: ["VERIFY_MN_MODE"], message: "must be live in production (mock needs ALLOW_MOCK_PAYMENTS=true, never on a production deploy)" });
    if ((process.env.VERCEL_ENV === "production" || process.env.CONTEXT === "production") && !e.NEXT_PUBLIC_APP_URL.startsWith("https://"))
      ctx.addIssue({ code: "custom", path: ["NEXT_PUBLIC_APP_URL"], message: "must be https in production (QPay callbacks)" });
  });

function parse(): z.infer<typeof schema> {
  const r = schema.safeParse(process.env);
  if (r.success) return r.data;
  // Names and reasons only — never values.
  const lines = r.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n");
  // Production refuses to start. In development a service you haven't set up yet only warns, so the rest of the
  // app still runs; the feature that needs it fails when used.
  if (process.env.NODE_ENV === "production") throw new Error(`Invalid environment variables:\n${lines}`);
  console.warn(`[env] Missing or invalid environment variables (development only, not fatal):\n${lines}`);
  return process.env as unknown as z.infer<typeof schema>;
}

export const env = parse();
export type Env = typeof env;
