import OpenAI from "openai";
import { FingerprintServerApiClient, Region } from "@fingerprint/node-sdk";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { aiUsage } from "@/db/schema";
import { getUser } from "@/lib/auth/server";
import { LOW_STOCK, orderStatusLabel, type Order } from "@/lib/catalog";
import { formatPrice } from "@/lib/utils";
import { getCatalog } from "@/server/catalog";
import { getOrdersFor } from "@/server/orders";

// Clients are created on first use, not at import: `next build` loads this module without production secrets.
let _openai: OpenAI | undefined;
const openai = () => (_openai ??= new OpenAI()); // reads OPENAI_API_KEY
const MODEL = "gpt-6.2-sol";
const FREE_CREDITS = 3; // per visitor per day (ai_usage)

let _fingerprint: FingerprintServerApiClient | undefined;
const fingerprint = () =>
  (_fingerprint ??= new FingerprintServerApiClient({
    apiKey: process.env.FINGERPRINT_SECRET_API_KEY!,
    region: ({ eu: Region.EU, ap: Region.AP } as Record<string, Region>)[process.env.NEXT_PUBLIC_FINGERPRINT_REGION ?? ""] ?? Region.Global,
  }));

const today = sql`current_date`;
const usageRow = (visitorId: string) => and(eq(aiUsage.visitorId, visitorId), eq(aiUsage.feature, "chat"), eq(aiUsage.day, today));
async function creditsLeft(visitorId: string) {
  const [row] = await db.select({ count: aiUsage.count }).from(aiUsage).where(usageRow(visitorId));
  return Math.max(0, FREE_CREDITS - (row?.count ?? 0));
}
/** Atomically takes one credit; returns credits left after it, or null when none were left. */
async function takeCredit(visitorId: string) {
  const [row] = await db
    .insert(aiUsage)
    .values({ visitorId, feature: "chat", count: 1 })
    .onConflictDoUpdate({ target: [aiUsage.visitorId, aiUsage.feature, aiUsage.day], set: { count: sql`${aiUsage.count} + 1` }, setWhere: sql`${aiUsage.count} < ${FREE_CREDITS}` })
    .returning({ count: aiUsage.count });
  return row ? FREE_CREDITS - row.count : null;
}
const refundCredit = (visitorId: string) => db.update(aiUsage).set({ count: sql`greatest(${aiUsage.count} - 1, 0)` }).where(usageRow(visitorId));

// The visitor ID comes from Fingerprint's server, never from the client, so it can't be spoofed.
// Bots (bad and good) and replayed identification payloads get null.
async function humanVisitorId(eventId: string | null) {
  if (!eventId) return null;
  // Rulesets only apply when their ID is passed; set FINGERPRINT_RULESET_ID after building one in the dashboard.
  const rulesetId = process.env.FINGERPRINT_RULESET_ID;
  const event = await fingerprint()
    .getEvent(eventId, rulesetId ? { ruleset_id: rulesetId } : undefined)
    .catch((err) => void console.error("[fingerprint]", err));
  if (event?.source !== "device" || event.replayed) return null;
  if (event.rule_action?.type === "block") {
    console.warn("[fingerprint] blocked by rule", event.rule_action.rule_id);
    return null;
  }
  if (!event.bot) console.error("[fingerprint] event has no bot result: is Bot Detection enabled for this workspace?");
  return event.bot === "not_detected" ? (event.identification?.visitor_id ?? null) : null;
}

const unverified = () => Response.json({ error: "We couldn’t verify your browser, so the stylist is unavailable." }, { status: 403 });

// ponytail: the whole active catalog fits in the prompt; swap for a search_products tool (hybrid search) past ~100 products.
async function setup() {
  const [{ products }, user] = await Promise.all([getCatalog(), getUser()]);
  const orders = user ? await getOrdersFor(user.id) : [];
  const catalog = products
    .map((p) =>
      [
        p.slug,
        p.name,
        p.categoryName,
        formatPrice(p.priceMnt) + (p.compareAtMnt ? ` (was ${formatPrice(p.compareAtMnt)})` : ""),
        p.stock === 0 ? "sold out" : p.stock <= LOW_STOCK ? `only ${p.stock} left` : "in stock",
        p.colors && `colors: ${p.colors.map((c) => c.name).join(", ")}`,
        p.sizes && `sizes: ${p.sizes.join(", ")}`,
        `rated ${p.rating}/5 (${p.reviewCount})`,
        p.description,
        p.specs.map(([k, v]) => `${k}: ${v}`).join("; "),
      ]
        .filter(Boolean)
        .join(" | "),
    )
    .join("\n");
  const orderList = orders
    .map((o) => `${o.number} | ${o.date.slice(0, 10)} | ${orderStatusLabel[o.status]} | ${o.carrier ?? ""} ${o.trackingNumber ?? ""} | ${formatPrice(o.totalMnt)} | ${o.items.map((i) => i.name).join(", ")} | ${o.events.at(-1)?.note ?? ""}`)
    .join("\n");
  const shopper = user
    ? `The shopper is ${user.name.split(" ")[0]}. ${orders.length ? `Their orders (number | date | status | carrier tracking | total | items | latest update):\n${orderList}` : "They have no orders yet."}`
    : "The shopper isn't signed in, so you can't see their orders: ask them to sign in to track one.";

  const instructions = `You are the Maison Stylist, the shopping assistant for Maison ("Goods for living"), a store for home goods and knitwear. Prices are in USD; shipping is free over $75.
Be warm and concise: 2-4 sentences, plain text, no markdown. Only recommend products from the catalog below and never invent products, prices or stock. You can't place orders or change the cart: the shopper adds items from the product cards.
When you recommend products, call show_products with up to 3 slugs first, then write your reply naming them.${orders.length ? " When asked about an order, call show_order first, then reply." : ""}
${shopper}

Catalog (slug | name | category | price | stock | options | rating | description | specs):
${catalog}`;

  const tools: OpenAI.Responses.Tool[] = [
    {
      type: "function",
      name: "show_products",
      description: "Show product cards (image, price, Add to bag) in the chat.",
      strict: true,
      parameters: {
        type: "object",
        properties: { slugs: { type: "array", items: { type: "string", enum: products.map((p) => p.slug) } } },
        required: ["slugs"],
        additionalProperties: false,
      },
    },
    // An empty enum is invalid, so the order tool only exists for shoppers with orders.
    ...(orders.length
      ? [
          {
            type: "function",
            name: "show_order",
            description: "Show an order status card with its tracking number.",
            strict: true,
            parameters: {
              type: "object",
              properties: { number: { type: "string", enum: orders.map((o) => o.number) } },
              required: ["number"],
              additionalProperties: false,
            },
          } satisfies OpenAI.Responses.Tool,
        ]
      : []),
  ];
  return { base: { model: MODEL, instructions, tools, reasoning: { effort: "low" }, max_output_tokens: 2000, stream: true } as const, orders };
}

const Body = z.object({
  eventId: z.string().max(100),
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(2000) }))
    .min(1)
    .max(20),
});

export async function GET(req: Request) {
  const visitorId = await humanVisitorId(new URL(req.url).searchParams.get("eventId"));
  if (!visitorId) return unverified();
  return Response.json({ credits: await creditsLeft(visitorId) });
}

export async function POST(req: Request) {
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "That message couldn’t be sent." }, { status: 400 });

  const visitorId = await humanVisitorId(body.data.eventId);
  if (!visitorId) return unverified();

  // Reserved before awaiting OpenAI, in one statement, so parallel requests can't overspend.
  const left = await takeCredit(visitorId);
  if (left === null) {
    return Response.json({ error: `You’ve used today’s ${FREE_CREDITS} free messages. Come back tomorrow!` }, { status: 402, headers: { "x-credits-left": "0" } });
  }

  const { base, orders } = await setup();
  const first = await openai().responses.create({ ...base, input: body.data.messages }).catch((err) => void console.error("[chat]", err));
  if (!first) {
    await refundCredit(visitorId); // a bad key or an outage shouldn't burn a credit
    return Response.json({ error: "The stylist is unavailable right now. Please try again." }, { status: 502 });
  }

  // NDJSON events: {type:"text",delta} | {type:"products",slugs} | {type:"order",order}
  const events = async function* () {
    let stream = first;
    try {
      for (let round = 0; round < 3; round++) {
        let responseId = "";
        const outputs: OpenAI.Responses.ResponseInputItem[] = [];
        for await (const e of stream) {
          if (e.type === "response.created") responseId = e.response.id;
          else if (e.type === "response.output_text.delta") yield { type: "text", delta: e.delta };
          else if (e.type === "response.output_item.done" && e.item.type === "function_call") {
            const args = JSON.parse(e.item.arguments);
            if (e.item.name === "show_order") yield { type: "order", order: orders.find((o) => o.number === args.number) satisfies Order | undefined };
            else yield { type: "products", slugs: args.slugs };
            outputs.push({ type: "function_call_output", call_id: e.item.call_id, output: "Shown to the shopper. Now reply in text." });
          } else if (e.type === "response.failed" || e.type === "error") console.error("[chat]", e);
        }
        if (!outputs.length) return;
        stream = await openai().responses.create({ ...base, previous_response_id: responseId, input: outputs });
      }
    } catch (err) {
      console.error("[chat]", err); // the client keeps any partial text and shows a fallback otherwise
    }
  };

  const gen = events();
  const encoder = new TextEncoder();
  // pull-based so nothing is enqueued after the client disconnects; cancel() stops the OpenAI stream.
  const ndjson = new ReadableStream({
    async pull(controller) {
      const { value, done } = await gen.next();
      if (done) controller.close();
      else controller.enqueue(encoder.encode(JSON.stringify(value) + "\n"));
    },
    async cancel() {
      await gen.return(undefined);
    },
  });
  return new Response(ndjson, { headers: { "Content-Type": "application/x-ndjson", "x-credits-left": String(left) } });
}
