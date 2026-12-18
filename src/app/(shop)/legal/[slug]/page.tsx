import { Suspense, type ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { NavLinks } from "@/components/account/account-nav";
import { Eyebrow } from "@/components/shop/section-heading";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/lib/utils";

// Terms and privacy: production drafts written from the code, pending attorney review. Every [bracketed] value is
// unconfirmed and must be filled in before launch. Shipping copy below is still placeholder.
// The privacy policy describes real data flows: update it with any change to what we collect or who receives it.

// A body entry is a plain paragraph (string) or JSX for links, emphasis and lists.
type Doc = { title: string; updated: string; intro: string; sections: [heading: string, ...body: ReactNode[]][] };

const DOCS: Record<string, Doc> = {
  terms: {
    title: "Terms of service",
    updated: "2026-12-13",
    intro:
      "These terms are an agreement between you and [Legal entity name] (“Maison,” “we,” “us”), which runs the Maison online store. They cover browsing the store, creating an account, buying from us, writing reviews and using the Maison Stylist. By creating an account, placing an order or otherwise using the store, you agree to these terms and the policies they mention. If you don’t agree, please don’t use the store.",
    sections: [
      [
        "1. About Maison",
        "Maison sells home goods, furniture, ceramics, textiles and knitwear online. We are the seller of every product in the store; it isn’t a marketplace for other sellers.",
        "We currently sell and ship only to addresses in the United States, and all prices are in US dollars.",
      ],
      [
        "2. Who can use the store",
        "You must be at least [18] years old, or the age of majority where you live if that’s older, to create an account or place an order. The store isn’t intended for children under 13.",
      ],
      [
        "3. Your account",
        "You can browse and fill your bag without an account. You need one to save a wishlist or check out. You can sign up with an email and password, or with Google, in which case Google’s terms and privacy policy also apply to how you sign in.",
        "Give us accurate information, keep your password private and don’t share your account. You’re responsible for what happens on your account. If you think someone else has used it, email us right away at [help@maison.example].",
        "We email you about your orders, such as confirmations and shipping updates, at your account email address. You agree to receive these messages, and notices about these terms, electronically.",
        "To delete your account, email [help@maison.example] from the address on your account and we’ll delete it within [48 hours]. This removes your profile, bag, wishlist and reviews. We keep records of past orders, including the email and shipping address used, for tax, accounting and legal purposes, but they’re no longer linked to an account.",
      ],
      [
        "4. Orders and payment",
        "Prices, product details and availability can change until you place your order. When you check out, we confirm your items are in stock and hold them for about 30 minutes while you pay on Stripe’s secure checkout page. If you cancel or the time runs out, we release the hold and you aren’t charged. You can buy up to 99 of any one item per order, subject to stock.",
        "Payment is taken when you complete checkout, and your order is accepted once payment succeeds. We’ll show a confirmation page and email you a receipt.",
        "Sales tax is calculated from your shipping address and shown, along with your shipping options and their cost, before you pay.",
        "Payments are processed by Stripe, and Stripe’s terms and privacy policy apply to its checkout. We accept the payment methods shown at checkout. Your card details go directly to Stripe; we never receive or store your full card number.",
        "You can enter one promotion code per order at checkout. Codes have no cash value, may expire and may carry their own conditions. We may refuse a code, or cancel an order placed with one, if the code was obtained or used improperly.",
        "We may cancel an order, even after accepting it, if an item turns out to be unavailable, a price or description was clearly wrong, or we reasonably suspect fraud or unauthorized use of a payment method. If we cancel, we’ll tell you and refund what you paid for the cancelled items to your original payment method.",
        "To change or cancel an order you’ve paid for, email us as soon as you can. We’ll do our best, but once an order has shipped, our returns policy applies instead.",
      ],
      [
        "5. Shipping, returns and refunds",
        <p key="policy">
          Shipping costs and times, returns, refunds and damaged or incorrect items are covered by our{" "}
          <Link href="/legal/shipping-returns">Shipping &amp; returns policy</Link>, which is part of these terms.
        </p>,
        "We ship only to US addresses. Delivery dates are estimates, not guarantees. When your order ships we’ll email you tracking details, which you can also find under Orders in your account. Title and risk of loss pass to you when your order is delivered.",
        "Returns are started by emailing [help@maison.example] with your order number. Approved refunds go back to your original payment method. We may refund part of an order, for example when only some items are returned. Your bank may take several business days to show a refund.",
      ],
      [
        "6. Products",
        "We try to describe and picture every product accurately. Colors and finishes can look different on screens, natural materials vary from piece to piece, and measurements are approximate. Stock shown in the store can lag behind; availability is confirmed at checkout.",
        "We don’t give a separate written warranty on products unless a product page says so. Products come with our returns policy and any warranties that apply by law.",
      ],
      [
        "7. Reviews",
        "Once an order has been delivered, you can review the products in it. Your review is published right away with your star rating, the date, a short form of your name (for example, “Hannah W.”) and a “Verified buyer” label. You can post one review per product; posting again replaces your earlier review.",
        "Reviews must be your own genuine, first-hand opinion. Don’t post anything false or misleading, abusive, hateful, sexually explicit or unlawful, anything that infringes someone else’s rights or shares their personal information, or anything promotional. Don’t post a review you were paid or rewarded for.",
        "You keep ownership of your reviews. By posting one, you give us a non-exclusive, royalty-free, worldwide license to host, store, reproduce, display and distribute it in the Maison store, and to include your rating in the product’s overall rating, for as long as it remains in the store. Reviews are deleted when your account is deleted.",
        "Reviews are their authors’ opinions, not ours. We may remove a review that breaks these terms, but we don’t edit reviews or remove them because they’re negative.",
      ],
      [
        "8. The Maison Stylist and AI features",
        "The Maison Stylist is an AI shopping assistant. It can suggest products from our catalog and, if you’re signed in, answer questions about your recent orders. This section applies to the Stylist and to any other feature in the store labeled as AI.",
        <p key="accuracy">
          <strong>AI output can be wrong.</strong> The Stylist may misstate a price, stock level, size, material or policy, or suggest something that
          doesn’t suit you. The product page, your checkout page and these terms are what count. Nothing the Stylist says is an offer, a promise or a
          change to a price or to these terms. Check the details that matter to you, like dimensions and materials, before you buy.
        </p>,
        "The Stylist can’t place orders, change your bag, apply discounts or issue refunds. You add any suggested product to your bag yourself.",
        <p key="data">
          To answer you, we send your messages to our AI provider, OpenAI, together with our product catalog and, if you’re signed in, your first name
          and details of your recent orders. You give us permission to process your messages this way. Don’t share sensitive information, such as card
          numbers, passwords or health details, in chat. We don’t save conversations to your account; they’re gone when you reload or leave the store.
          Our <Link href="/legal/privacy">Privacy policy</Link> explains more.
        </p>,
        "The Stylist is free, with a daily limit on messages per browser (currently 3 a day). To prevent abuse, we use Fingerprint to check that each request comes from a real browser and not a bot. If your browser can’t be verified, for example because an ad blocker stops the check, the Stylist won’t be available to you. We may change the limit, or pause or end the Stylist, at any time.",
        "Don’t try to get around the message limit or the bot check, extract the Stylist’s instructions, or use it for anything other than shopping with us.",
      ],
      [
        "9. Acceptable use",
        "When using the store, don’t:",
        <ul key="list">
          <li>break the law, commit fraud, or use a payment method you aren’t authorized to use;</li>
          <li>access, or try to access, the admin area or anyone else’s account, orders or data, or get around sign-in or other security measures;</li>
          <li>use bots, scrapers or other automated tools to browse, buy, hold stock or use the Stylist, other than general-purpose search engines;</li>
          <li>get around usage limits, bot detection or other technical restrictions;</li>
          <li>disrupt or overload the store, probe it for vulnerabilities, or upload malicious code;</li>
          <li>copy or reuse our product photos, videos or descriptions for commercial purposes without our permission; or</li>
          <li>impersonate anyone or misrepresent your connection with anyone.</li>
        </ul>,
      ],
      [
        "10. Our content",
        "The store and its content, including the Maison name and logo, product photos and videos, descriptions, design and software, belong to us or our licensors and are protected by intellectual property laws. We give you a limited, personal, non-transferable and revocable permission to use the store to shop with us. Except where the law allows it, you may not copy, modify, distribute or create works based on our content.",
      ],
      [
        "11. Third-party services",
        "The store relies on other companies’ services, including Stripe for payments and sales tax, Google for optional sign-in, OpenAI for the Stylist, Fingerprint for bot detection, Resend for order emails, ImageKit for product images and video, and our hosting, database and sign-in providers. When you use Stripe’s checkout or sign in with Google, you deal with that company directly and its terms apply too. We’re not responsible for services we don’t control, but this doesn’t reduce our responsibility to you for your order.",
      ],
      [
        "12. Disclaimers",
        <p key="disclaimer">
          <strong>
            To the fullest extent permitted by law, the store, the Maison Stylist and all content and AI output are provided “as is” and “as available,”
            without warranties of any kind, express or implied, including implied warranties of merchantability, fitness for a particular purpose, title
            and non-infringement. We don’t promise that the store will be uninterrupted, error-free or secure, or that AI output will be accurate or
            complete.
          </strong>
        </p>,
        "This doesn’t limit our returns policy or any warranty on products that applies by law. Some states don’t allow certain warranties to be excluded, so some of these exclusions may not apply to you.",
      ],
      [
        "13. Limitation of liability",
        <p key="cap">
          <strong>
            To the fullest extent permitted by law, neither Maison nor its owners, employees or suppliers will be liable for any indirect, incidental,
            special, consequential or punitive damages, or for lost profits, data or goodwill, arising out of or relating to these terms, the store, the
            Stylist or any product, even if we were told such damages were possible. Our total liability for any claim is limited to the greater of the
            amount you paid us for the order the claim relates to and US$[100].
          </strong>
        </p>,
        "These limits don’t apply to liability for personal injury caused by a product we sold, to our fraud, gross negligence or willful misconduct, or to any other liability that can’t be limited by law.",
      ],
      [
        "14. Indemnity",
        "If a third party makes a claim against us because you broke these terms or the law, or because a review you posted infringes someone’s rights, you agree to cover our reasonable losses and costs from that claim, including reasonable attorneys’ fees, to the extent the law allows. We’ll tell you about the claim and let you take part in the defense.",
      ],
      [
        "15. Suspension and termination",
        "You can stop using the store at any time and ask us to delete your account as described above.",
        "We may suspend or close your account, block your access to the Stylist, remove your reviews, or refuse or cancel orders if you break these terms, if we reasonably suspect fraud or abuse, or if the law requires it. We may also change, pause or stop any part of the store, including the Stylist. If we close your account, any order you’ve already paid for will be shipped or refunded.",
        "Terms that by their nature should continue after your account closes, including the disclaimers, the limitation of liability, the indemnity and the dispute terms, continue to apply.",
      ],
      [
        "16. Changes to these terms",
        "We may update these terms, for example when we add features or the law changes. We’ll post the new version here with a new “Last updated” date and, for material changes, give you notice by email or in the store before they take effect. The terms in effect when you place an order apply to that order. If you keep using the store after a change takes effect, the new terms apply to you.",
      ],
      [
        "17. Governing law and disputes",
        "These terms are governed by the laws of the State of [New York] and applicable US federal law, without regard to conflict-of-law rules. If you’re a consumer, you also keep any protection the laws of your home state give you that can’t be waived by contract.",
        "If you have a problem, please email [help@maison.example] first; most issues can be sorted out that way. If we can’t resolve a dispute within [30] days, it will be decided by the state or federal courts located in [New York County, New York], and you and we agree to their jurisdiction. Either of us may instead bring an individual claim in small-claims court if it qualifies.",
      ],
      [
        "18. General",
        <p key="general">
          These terms, together with our <Link href="/legal/privacy">Privacy policy</Link> and{" "}
          <Link href="/legal/shipping-returns">Shipping &amp; returns policy</Link>, are the entire agreement between you and us about the store. If
          any part of these terms can’t be enforced, the rest still applies. If we don’t enforce a term right away, we haven’t waived it. You can’t
          transfer these terms without our permission; we may transfer them to a business that takes over the store. We’re not responsible for delays
          or failures caused by events beyond our reasonable control, such as carrier delays, severe weather or outages at services we rely on.
        </p>,
      ],
      ["19. Contact", "[Legal entity name], [Business address]. Email [help@maison.example]."],
    ],
  },
  privacy: {
    title: "Privacy policy",
    updated: "2026-12-13",
    intro:
      "This policy explains what personal information [Legal entity name] (“Maison,” “we,” “us”) collects when you use the Maison online store, including the Maison Stylist and our order emails, how we use it, who receives it and the choices you have. We don’t sell your personal information, and we don’t use it for advertising.",
    sections: [
      [
        "1. Information you give us",
        <ul key="given">
          <li>
            <strong>Account details.</strong> Your name, email address and password when you sign up. Your password is stored only in hashed form by
            our sign-in provider, so no one at Maison can read it. If you sign in with Google instead, Google shares your name, email address and
            profile picture with us, and our sign-in provider stores the sign-in tokens Google issues.
          </li>
          <li>
            <strong>Orders.</strong> You enter your name, shipping address and payment details on Stripe’s checkout page. Stripe sends us your
            shipping name and address, the amounts paid and how you paid (the card type and last four digits, or Apple Pay or Google Pay). We never
            receive your full card number. With each order we keep the items, prices, your email address, its status history and any carrier and
            tracking number.
          </li>
          <li>
            <strong>Reviews.</strong> Your rating, review title and text. Reviews are public: anyone can see them, along with a short form of your
            name (such as “Hannah W.”) and the date.
          </li>
          <li>
            <strong>Messages to the Maison Stylist.</strong> What you type in chat. Section 3 explains how these are handled.
          </li>
          <li>
            <strong>Messages to us.</strong> Anything you include when you email us, for example about an order, a return or your account.
          </li>
        </ul>,
        "Photos you choose for photo search stay in your browser. They aren’t uploaded to us.",
      ],
      [
        "2. Information collected automatically",
        <ul key="auto">
          <li>
            <strong>Sign-in sessions.</strong> When you sign in, our sign-in provider records your IP address and your browser’s user agent (its name,
            version and operating system) with the session.
          </li>
          <li>
            <strong>Your bag, wishlist and compare list.</strong> We store your bag on our servers. If you aren’t signed in, it’s linked to a cookie
            in your browser; once you sign in, it’s linked to your account, as is your wishlist. Your compare list is kept only in your browser.
          </li>
          <li>
            <strong>Bot checks for the Stylist.</strong> We use Fingerprint to tell real visitors from bots. Its script is downloaded from Fingerprint
            on store pages and reads characteristics of your browser and device. It sends those characteristics to Fingerprint, with your IP address,
            only when you open or use the Stylist. Fingerprint returns an identifier for your browser and whether it looks like a bot. We store that
            identifier with a daily count of your Stylist messages.
          </li>
          <li>
            <strong>Server logs.</strong> Our hosting provider, [hosting provider], logs requests to the store, including IP addresses, to run and
            secure it.
          </li>
        </ul>,
        "We don’t use analytics, advertising or social media tracking tools.",
      ],
      [
        "3. The Maison Stylist",
        "The Stylist is our AI shopping assistant, provided by OpenAI. Each time you send a message, we send OpenAI your messages from the current conversation, our product catalog and, if you’re signed in, your first name and details of up to 10 recent orders: order number, date, status, items, total, carrier, tracking number and latest update. We don’t send your email address, shipping address or payment details.",
        "We don’t save your conversations; they disappear from the store when you reload or leave it. OpenAI keeps them for at least 30 days under its own data policies. Please don’t share sensitive information, such as card numbers, passwords or health details, in chat.",
      ],
      [
        "4. How we use your information",
        <ul key="use">
          <li>to take payment for your orders, ship them, and handle returns and refunds;</li>
          <li>to run your account and keep you signed in;</li>
          <li>to email you about your orders, such as confirmations and shipping and delivery updates;</li>
          <li>to publish your reviews and calculate product ratings;</li>
          <li>to answer your questions through the Stylist and by email;</li>
          <li>to prevent fraud, bots and abuse, enforce the Stylist’s daily message limit and keep the store secure;</li>
          <li>to keep the tax and accounting records the law requires; and</li>
          <li>to run the business, for example by reviewing sales and stock levels in our admin tools.</li>
        </ul>,
        "We only send order emails. We don’t send marketing emails.",
      ],
      [
        "5. Who we share it with",
        "We share personal information only with the service providers that run parts of the store for us, and only what each one needs:",
        <ul key="share">
          <li>
            <strong>Stripe</strong> processes payments, checks for fraud and calculates sales tax. It receives what you enter on its checkout page,
            plus the email address and items we send it.
          </li>
          <li>
            <strong>Neon</strong> hosts our database and runs our sign-in service, so it stores the information described in this policy.
          </li>
          <li>
            <strong>Google</strong> handles sign-in if you choose “Continue with Google.”
          </li>
          <li>
            <strong>OpenAI</strong> powers the Stylist and receives what’s described in section 3.
          </li>
          <li>
            <strong>Fingerprint</strong> runs the bot check described in section 2.
          </li>
          <li>
            <strong>Resend</strong> delivers our order emails. It receives your email address and name, your shipping address, the order details and
            any tracking number.
          </li>
          <li>
            <strong>ImageKit</strong> streams product videos. Your browser connects to it directly, so it receives your IP address and browser
            details.
          </li>
          <li>
            <strong>[Hosting provider]</strong> hosts the store and receives the request data described in section 2.
          </li>
        </ul>,
        "Our staff with admin access can see orders, including your name, email address and shipping address, to fulfill them and help you. Reviews are public. We may also disclose information when the law requires it, to protect our rights or someone’s safety, or to a business that takes over the store. Otherwise, we share it only when you ask us to.",
        "We don’t sell your personal information or share it for targeted advertising.",
      ],
      [
        "6. Cookies and browser storage",
        "We use only what the store needs to work:",
        <ul key="cookies">
          <li>
            <strong>Bag cookie</strong> (<code>cart_id</code>): keeps your bag before you sign in. It can’t be read by scripts on the page and expires
            after 30 days.
          </li>
          <li>
            <strong>Sign-in cookies</strong>, set by our sign-in provider, keep you signed in until you sign out or the session expires.
          </li>
          <li>
            <strong>Compare list</strong> (local storage): stays in your browser until you clear it.
          </li>
          <li>
            <strong>Bot check result</strong> (session storage): Fingerprint’s result is reused for up to an hour in the same browser tab, then
            discarded.
          </li>
        </ul>,
        "If you block cookies, your bag and sign-in won’t work. If you block Fingerprint, for example with an ad blocker, the Stylist won’t be available.",
      ],
      [
        "7. How long we keep it",
        <ul key="retention">
          <li>
            <strong>Account details, saved bag, wishlist, reviews and sign-in records:</strong> until your account is deleted. You can also ask us to
            remove a review sooner.
          </li>
          <li>
            <strong>Guest bags:</strong> [90 days] after they were last changed.
          </li>
          <li>
            <strong>Orders:</strong> [7 years], for tax and accounting. If you delete your account, we keep them, but they’re no longer linked to it.
          </li>
          <li>
            <strong>Stylist message counts:</strong> [30 days].
          </li>
          <li>
            <strong>Emails you send us:</strong> [2 years].
          </li>
          <li>
            <strong>Server logs:</strong> [retention period set by our hosting provider].
          </li>
        </ul>,
        "Stripe, OpenAI, Fingerprint, Resend and our other providers keep the information they receive for the periods in their own policies.",
      ],
      [
        "8. Your choices and rights",
        "You can update your name on your account page, remove items from your bag and wishlist, clear your compare list and sign out at any time. Your email address can’t be changed in the store; email us if it needs correcting.",
        <p key="delete">
          <strong>Deleting your account.</strong> Email [help@maison.example] from the address on your account and we’ll delete it within [48 hours].
          This deletes your profile, sign-in records, saved bag, wishlist and reviews. Your order records stay, unlinked from you, for the period in
          section 7. Copies held by our providers are kept under their own policies.
        </p>,
        "You can also ask us for a copy of your personal information, or ask us to correct or delete it, by emailing [help@maison.example]. To protect your account, we’ll ask you to write from the email address on it. We’ll reply within [45 days]. Depending on where you live, you may have additional rights under state law, including the right to appeal our decision; [we offer the rights above to all customers, wherever they live].",
        "We don’t sell or share personal information for targeted advertising, so there’s nothing to opt out of.",
      ],
      [
        "9. Security",
        "Card details are entered on Stripe’s checkout page and never reach our servers. Passwords are stored only in hashed form. Only staff accounts with admin access can see other customers’ orders, and every request to view an order checks that it belongs to the signed-in customer. No system is perfectly secure, so please use a strong password that you don’t use anywhere else.",
      ],
      [
        "10. Children",
        "The store isn’t intended for children under 13, and we don’t knowingly collect their personal information. You must be at least [18] to have an account. If you think a child has given us personal information, email [help@maison.example] and we’ll delete it.",
      ],
      [
        "11. Where we process data",
        "The store is for customers in the United States, and our database is hosted in the United States. Some of our providers may process information in other countries under their own safeguards.",
      ],
      [
        "12. Changes to this policy",
        "If we change how we handle personal information, we’ll update this policy and the “Last updated” date. For material changes, we’ll notify you by email or in the store before they take effect.",
      ],
      ["13. Contact", "[Legal entity name], [Business address]. Email [help@maison.example]."],
    ],
  },
  "shipping-returns": {
    title: "Shipping & returns",
    updated: "2026-12-01",
    intro: "We ship from our Brooklyn studio to addresses in the United States.",
    sections: [
      [
        "Shipping rates",
        "Standard shipping is $5.99, or free on orders over $75. Express shipping is $14.99.",
        "Orders are packed within one business day. Standard delivery takes 3–5 business days; Express takes 1–2.",
      ],
      ["Tracking", "You’ll get an email with a tracking link when your order ships. You can also follow it from Orders in your account."],
      [
        "Returns",
        "You can return unused items in their original condition within 30 days of delivery. Email help@maison.example with your order number to start a return and we’ll send a prepaid label.",
        "Refunds go back to your original payment method within 5–10 business days after we receive the item.",
      ],
      ["Damaged or wrong items", "If something arrives damaged or isn’t what you ordered, email us within 7 days with a photo and we’ll replace or refund it at no cost."],
    ],
  },
};

export function generateStaticParams() {
  return Object.keys(DOCS).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps<"/legal/[slug]">): Promise<Metadata> {
  return { title: DOCS[(await params).slug]?.title ?? "Not found" };
}

const NAV = Object.entries(DOCS).map(([slug, d]) => ({ href: `/legal/${slug}`, label: d.title }));

export default function LegalPage({ params }: PageProps<"/legal/[slug]">) {
  return (
    <div className="mx-auto grid max-w-5xl grid-cols-1 gap-10 px-4 pt-10 sm:px-6 md:grid-cols-[12rem_1fr] md:gap-16 md:pt-16">
      <NavLinks
        items={NAV}
        label="Legal"
        className="-mx-4 flex gap-1 overflow-x-auto px-4 text-sm md:sticky md:top-28 md:mx-0 md:flex-col md:self-start md:px-0"
        linkClassName="shrink-0 rounded-lg px-3 py-2 text-muted-foreground hover:text-foreground aria-[current=page]:bg-secondary aria-[current=page]:font-medium aria-[current=page]:text-foreground"
      />
      <Suspense
        fallback={
          <div className="max-w-2xl space-y-4">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-12 w-80 max-w-full" />
            <Skeleton className="h-40" />
          </div>
        }
      >
        <LegalDoc params={params} />
      </Suspense>
    </div>
  );
}

async function LegalDoc({ params }: { params: PageProps<"/legal/[slug]">["params"] }) {
  const doc = DOCS[(await params).slug];
  if (!doc) notFound();

  return (
    <article className="max-w-2xl">
      <Eyebrow>Legal</Eyebrow>
      <h1 className="mt-3 font-heading text-4xl font-medium tracking-tight md:text-5xl">{doc.title}</h1>
      <p className="mt-3 text-sm text-muted-foreground">Last updated {formatDate(doc.updated)}</p>
      <p className="mt-8 text-lg leading-8">{doc.intro}</p>
      {doc.sections.map(([heading, ...body]) => (
        <section key={heading} className="mt-10">
          <h2 className="font-heading text-2xl font-medium">{heading}</h2>
          <div className="mt-3 space-y-3 leading-7 text-muted-foreground [&_a]:font-medium [&_a]:text-foreground [&_a]:underline [&_a]:underline-offset-4 [&_strong]:font-medium [&_strong]:text-foreground [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">
            {body.map((p, i) => (typeof p === "string" ? <p key={i}>{p}</p> : p))}
          </div>
        </section>
      ))}
    </article>
  );
}
