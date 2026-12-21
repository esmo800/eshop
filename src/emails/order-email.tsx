import { Body, Button, Column, Container, Head, Heading, Hr, Html, Link, Preview, Row, Section, Text } from "@react-email/components";
import { addressLines, type AdminOrder } from "@/lib/catalog";
import { formatDate, formatPrice } from "@/lib/utils";

export type OrderEmailKind = "confirmation" | "shipped" | "delivered" | "refunded" | "payment_refund_pending";

const COPY: Record<OrderEmailKind, { subject: string; heading: string; intro: string }> = {
  confirmation: {
    subject: "Your order is confirmed",
    heading: "Thank you for your order",
    intro: "we’ve received your order and we’re getting it ready. We’ll email you again when it ships.",
  },
  shipped: {
    subject: "Your order is on its way",
    heading: "Your order has shipped",
    intro: "good news: your order has left our studio and is on its way to you.",
  },
  delivered: {
    subject: "Your order was delivered",
    heading: "Your order has arrived",
    intro: "we hope you love it. If anything isn’t right, let us know and we’ll make it right.",
  },
  payment_refund_pending: {
    subject: "Таны төлбөрийг буцаана",
    heading: "Захиалгыг биелүүлэх боломжгүй боллоо",
    intro:
      "таны төлбөр захиалгын хугацаа дууссаны дараа орж ирсэн бөгөөд энэ хооронд бараа дууссан байна. Бид төлбөрийг тань бүрэн буцаана. Буцаалт хийх дансаа бидэнд имэйлээр эсвэл утсаар мэдэгдэнэ үү.",
  },
  refunded: {
    subject: "Your refund is on its way",
    heading: "We’ve issued your refund",
    intro: "your refund is on its way back to your original payment method. Most banks show it within 5–10 business days.",
  },
};

const TRACKING: Record<string, string> = {
  UPS: "https://www.ups.com/track?tracknum=",
  USPS: "https://tools.usps.com/go/TrackConfirmAction?tLabels=",
  FedEx: "https://www.fedex.com/fedextrack/?trknbr=",
  DHL: "https://www.dhl.com/global-en/home/tracking/tracking-express.html?tracking-id=",
};

export const orderEmailSubject = (kind: OrderEmailKind, order: AdminOrder) => `${COPY[kind].subject} · ${order.number}`;

/** All order emails share one layout; `kind` swaps the copy and the extra block. */
export function OrderEmail({ kind, order, orderUrl, refundMnt }: { kind: OrderEmailKind; order: AdminOrder; orderUrl: string; refundMnt?: number }) {
  const copy = COPY[kind];
  const first = order.shippingAddress?.name?.split(" ")[0];
  const a = order.shippingAddress;
  const totals = [
    ["Subtotal", formatPrice(order.subtotalMnt)],
    ["Shipping", order.shippingMnt ? formatPrice(order.shippingMnt) : "Free"],
    ...(order.discountMnt ? [["Discount", `−${formatPrice(order.discountMnt)}`]] : []),
    ...(order.taxMnt ? [["Tax", formatPrice(order.taxMnt)]] : []),
  ];

  return (
    <Html lang="en">
      <Head />
      <Preview>{`${copy.heading} · ${order.number}`}</Preview>
      <Body style={{ margin: 0, backgroundColor: c.bg, fontFamily: sans, color: c.fg }}>
        <Container style={{ maxWidth: 560, margin: "0 auto", padding: "40px 24px" }}>
          <Text style={{ fontFamily: serif, fontSize: 24, margin: "0 0 32px", letterSpacing: "-0.01em" }}>Maison</Text>

          <Section style={{ backgroundColor: c.card, border: `1px solid ${c.border}`, borderRadius: 16, padding: "32px 28px" }}>
            <Heading style={{ fontFamily: serif, fontWeight: 400, fontSize: 30, lineHeight: "36px", margin: "0 0 12px" }}>{copy.heading}</Heading>
            <Text style={{ ...p, margin: "0 0 24px" }}>
              {first ? `Hi ${first}, ` : "Hi, "}
              {copy.intro}
            </Text>

            {kind === "shipped" && order.trackingNumber && (
              <Section style={{ backgroundColor: c.muted, borderRadius: 12, padding: "16px 20px", marginBottom: 24 }}>
                <Text style={label}>Tracking</Text>
                <Text style={{ ...p, margin: "4px 0 0" }}>
                  {order.carrier} · <span style={{ fontFamily: "Menlo, monospace", fontSize: 13 }}>{order.trackingNumber}</span>
                </Text>
                {order.carrier && TRACKING[order.carrier] && (
                  <Link href={TRACKING[order.carrier] + encodeURIComponent(order.trackingNumber)} style={{ ...p, color: c.fg, textDecoration: "underline" }}>
                    Track your package
                  </Link>
                )}
              </Section>
            )}

            {kind === "refunded" && refundMnt !== undefined && (
              <Section style={{ backgroundColor: c.muted, borderRadius: 12, padding: "16px 20px", marginBottom: 24 }}>
                <Text style={label}>Refund</Text>
                <Text style={{ ...p, margin: "4px 0 0" }}>
                  {formatPrice(refundMnt)} to {order.payment}
                </Text>
                {order.refundedMnt < order.totalMnt && (
                  <Text style={{ ...small, margin: "4px 0 0" }}>
                    {formatPrice(order.refundedMnt)} of {formatPrice(order.totalMnt)} refunded so far
                  </Text>
                )}
              </Section>
            )}

            <Button href={orderUrl} style={{ backgroundColor: c.primary, color: c.card, borderRadius: 999, padding: "12px 24px", fontSize: 14 }}>
              View your order
            </Button>

            <Hr style={{ borderColor: c.border, margin: "32px 0 20px" }} />
            <Text style={label}>
              Order {order.number} · {formatDate(order.date)}
            </Text>
            {order.items.map((it) => (
              <Row key={`${it.slug}-${it.options}`} style={{ marginTop: 12 }}>
                <Column>
                  <Text style={{ ...p, margin: 0 }}>
                    {it.qty} × {it.name}
                  </Text>
                  {it.options && <Text style={{ ...small, margin: 0 }}>{it.options}</Text>}
                </Column>
                <Column align="right" style={{ verticalAlign: "top" }}>
                  <Text style={{ ...p, margin: 0 }}>{formatPrice(it.unitPriceMnt * it.qty)}</Text>
                </Column>
              </Row>
            ))}

            <Hr style={{ borderColor: c.border, margin: "20px 0 12px" }} />
            {totals.map(([k, v]) => (
              <Row key={k}>
                <Column>
                  <Text style={{ ...small, margin: "4px 0" }}>{k}</Text>
                </Column>
                <Column align="right">
                  <Text style={{ ...small, margin: "4px 0" }}>{v}</Text>
                </Column>
              </Row>
            ))}
            <Row>
              <Column>
                <Text style={{ ...p, fontWeight: 600, margin: "8px 0 0" }}>Total</Text>
              </Column>
              <Column align="right">
                <Text style={{ ...p, fontWeight: 600, margin: "8px 0 0" }}>{formatPrice(order.totalMnt)}</Text>
              </Column>
            </Row>

            {kind === "confirmation" && a && (
              <>
                <Hr style={{ borderColor: c.border, margin: "20px 0" }} />
                <Text style={label}>Shipping to</Text>
                <Text style={{ ...p, margin: "4px 0 0" }}>
                  {a.name}
                  <br />
                  {addressLines(a).map((line) => (
                    <span key={line}>
                      <br />
                      {line}
                    </span>
                  ))}
                </Text>
              </>
            )}
          </Section>

          <Text style={{ ...small, textAlign: "center", margin: "24px 0 0" }}>Maison · Furniture, ceramics, textiles and knitwear made to be lived with.</Text>
        </Container>
      </Body>
    </Html>
  );
}

// Brand palette as hex: email clients don't support oklch.
const c = { bg: "#faf6f1", card: "#fefcf9", fg: "#271d17", primary: "#31231b", muted: "#f2ece4", mutedFg: "#6e6058", border: "#e5dcd3" };
const serif = "Newsreader, Georgia, 'Times New Roman', serif";
const sans = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";
const p = { fontSize: 15, lineHeight: "24px" };
const small = { fontSize: 13, lineHeight: "20px", color: c.mutedFg };
const label = { ...small, margin: 0, fontSize: 11, letterSpacing: "0.08em", textTransform: "uppercase" as const };
