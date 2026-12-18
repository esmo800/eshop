"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { upload } from "@imagekit/next";
import {
  ArchiveIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ImagePlusIcon,
  Loader2Icon,
  PlusIcon,
  SparklesIcon,
  Trash2Icon,
  VideoIcon,
  XIcon,
} from "lucide-react";
import { toast } from "sonner";
import { ProductStatusBadge } from "@/components/admin/status-badge";
import { STORE_NAME } from "@/components/shop/logo";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { LOW_STOCK, type AdminProduct, type Category, type ProductStatus } from "@/lib/catalog";
import { cn } from "@/lib/utils";
import { saveProduct, setProductStatus } from "@/server/admin";

const STATUS_ITEMS = [
  { value: "active", label: "Active" },
  { value: "draft", label: "Draft" },
  { value: "archived", label: "Archived" },
];

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const priceInput = (mnt?: number) => (mnt ? String(mnt) : "");
const MB = 1024 * 1024;

/** Uploads one file straight from the browser to ImageKit, signed by the admin-only route. Resolves to its URL. */
async function uploadFile(file: File, onProgress?: (percent: number) => void) {
  const res = await fetch("/api/imagekit/auth");
  if (!res.ok) throw new Error("Only admins can upload. Sign in again and retry.");
  const { url } = await upload({
    ...(await res.json()),
    publicKey: process.env.NEXT_PUBLIC_IMAGEKIT_PUBLIC_KEY!,
    file,
    fileName: file.name,
    folder: "/maison/products",
    onProgress: onProgress && ((e) => onProgress(Math.round((e.loaded / e.total) * 100))),
  });
  return url!;
}
const errorText = (e: unknown) => (e instanceof Error ? e.message : "Please try again.");

type VariantRow = { id?: number; sku: string; color: string; size: string; price: string; compareAt: string; stock: string; threshold: string };

function Field({ label, id, hint, children }: { label: string; id: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function ProductEditor({ product, categories }: { product?: AdminProduct; categories: Category[] }) {
  const CATEGORY_ITEMS = categories.map((c) => ({ value: c.slug, label: c.name }));
  const categoryName = (slug: string) => categories.find((c) => c.slug === slug)?.name ?? slug;
  const router = useRouter();
  const isNew = !product;
  const [name, setName] = useState(product?.name ?? "");
  const [slug, setSlug] = useState(product?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(!isNew);
  const [category, setCategory] = useState(product?.category ?? "living");
  const [brand, setBrand] = useState(product?.brand ?? "Maison Studio");
  const [status, setStatus] = useState<ProductStatus>(product?.status ?? "draft");
  const [description, setDescription] = useState(product?.description ?? "");
  const [highlights, setHighlights] = useState((product?.highlights ?? []).join("\n"));
  const [tags, setTags] = useState<string[]>(product?.tags ?? []);
  const [tagDraft, setTagDraft] = useState("");
  const [attributes, setAttributes] = useState<[string, string][]>(product?.specs ?? [["", ""]]);
  const [media, setMedia] = useState<string[]>(product?.gallery ?? []);
  const [uploading, setUploading] = useState(0); // images in flight
  const [video, setVideo] = useState(product?.video ?? "");
  const [videoProgress, setVideoProgress] = useState<number | null>(null);
  const [variants, setVariants] = useState<VariantRow[]>(
    (product?.variants ?? [{ id: undefined, sku: "", color: undefined, size: undefined, priceMnt: 0, compareAtMnt: undefined, stock: 0, lowStockThreshold: LOW_STOCK }]).map(
      (v) => ({
        id: v.id,
        sku: v.sku,
        color: v.color ?? "",
        size: v.size ?? "",
        price: priceInput(v.priceMnt),
        compareAt: priceInput(v.compareAtMnt),
        stock: String(v.stock),
        threshold: String(v.lowStockThreshold),
      }),
    ),
  );
  const [metaTitle, setMetaTitle] = useState(product ? (product.seoTitle ?? `${product.name} | ${STORE_NAME}`) : "");
  const [metaDescription, setMetaDescription] = useState(product ? (product.seoDescription ?? product.description.slice(0, 155)) : "");
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);

  function generate() {
    if (!name.trim()) return toast.error("Add a product name first");
    setGenerating(true);
    // Fake AI call; the real one drafts copy from name, category and attributes.
    setTimeout(() => {
      const cat = categoryName(category).toLowerCase();
      setDescription(
        `Meet the ${name}: a quiet, considered piece of ${cat} made to be lived with. Crafted in small batches from natural materials, it is designed to soften and settle with every year of use, at home in a city apartment as much as a country house.`,
      );
      setHighlights(["Small-batch, natural materials", "Designed in Brooklyn, finished by hand", "Plastic-free packaging, carbon-neutral shipping"].join("\n"));
      setMetaTitle(`${name} | ${STORE_NAME}`);
      setMetaDescription(`Shop the ${name} at ${STORE_NAME}: ${cat} made in small batches from natural materials. Free shipping over $75.`);
      setGenerating(false);
      toast.success("Draft generated", { description: "Description, highlights and SEO filled in. Review before saving." });
    }, 1200);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return toast.error("Product name is required");
    const toMnt = (v: string) => Math.round(Number(v)) || 0;
    setSaving(true);
    const res = await saveProduct({
      id: product?.id,
      name,
      slug,
      category,
      brand,
      status,
      description,
      highlights: highlights.split("\n").map((h) => h.trim()).filter(Boolean),
      tags,
      specs: attributes.filter(([k, v]) => k.trim() && v.trim()),
      images: media,
      video: video || undefined,
      seoTitle: metaTitle,
      seoDescription: metaDescription,
      variants: variants.map((v) => ({
        id: v.id,
        sku: v.sku,
        color: v.color,
        size: v.size,
        priceMnt: toMnt(v.price),
        compareAtMnt: toMnt(v.compareAt) || undefined,
        stock: Number(v.stock) || 0,
        lowStockThreshold: Number(v.threshold) || 0,
      })),
    }).catch(() => ({ error: "Couldn’t save the product. Please try again.", id: undefined }));
    setSaving(false);
    if (res.error) return void toast.error(res.error);
    toast.success(isNew ? "Product created" : "Changes saved", { description: name });
    if (isNew) router.push(`/admin/products/${res.id}`);
  }

  async function addFiles(files: FileList | null) {
    const images = [...(files ?? [])].filter((f) => f.type.startsWith("image/"));
    const tooBig = images.filter((f) => f.size > 10 * MB);
    if (tooBig.length) toast.error("Images must be 10 MB or smaller", { description: tooBig.map((f) => f.name).join(", ") });
    const ok = images.filter((f) => f.size <= 10 * MB);
    if (!ok.length) return;
    setUploading((n) => n + ok.length);
    const results = await Promise.allSettled(ok.map((f) => uploadFile(f).finally(() => setUploading((n) => n - 1))));
    setMedia((m) => [...m, ...results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []))]);
    const failed = results.find((r) => r.status === "rejected");
    if (failed) toast.error("Some images didn’t upload", { description: errorText(failed.reason) });
  }

  async function addVideo(file?: File) {
    if (!file) return;
    if (!file.type.startsWith("video/")) return void toast.error("Choose a video file");
    if (file.size > 100 * MB) return void toast.error("Videos must be 100 MB or smaller");
    setVideoProgress(0);
    try {
      setVideo(await uploadFile(file, setVideoProgress));
    } catch (e) {
      toast.error("The video didn’t upload", { description: errorText(e) });
    }
    setVideoProgress(null);
  }

  function moveMedia(i: number, dir: -1 | 1) {
    setMedia((m) => {
      const next = [...m];
      [next[i], next[i + dir]] = [next[i + dir], next[i]];
      return next;
    });
  }

  function addTag() {
    const t = slugify(tagDraft);
    if (t && !tags.includes(t)) setTags([...tags, t]);
    setTagDraft("");
  }

  const updateVariant = (i: number, patch: Partial<VariantRow>) =>
    setVariants((vs) => vs.map((v, j) => (j === i ? { ...v, ...patch } : v)));
  const totalStock = variants.reduce((s, v) => s + (Number(v.stock) || 0), 0);
  const url = `maison.example/products/${slug || "new-product"}`;

  return (
    <form onSubmit={save} className="pb-24">
      <div className="grid gap-6 p-8 xl:grid-cols-3">
        {/* ---------------- Main column ---------------- */}
        <div className="grid content-start gap-6 xl:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Name" id="name">
                  <Input
                    id="name"
                    value={name}
                    placeholder="e.g. Linen Lounge Cushion"
                    onChange={(e) => {
                      setName(e.target.value);
                      if (!slugTouched) setSlug(slugify(e.target.value));
                    }}
                  />
                </Field>
                <Field label="Slug" id="slug" hint={`/${slug || "…"}`}>
                  <Input
                    id="slug"
                    value={slug}
                    onChange={(e) => {
                      setSlugTouched(true);
                      setSlug(slugify(e.target.value));
                    }}
                  />
                </Field>
              </div>

              <div className="grid gap-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="description">Description</Label>
                  <Button type="button" variant="outline" size="xs" onClick={generate} disabled={generating}>
                    {generating ? <Loader2Icon className="animate-spin" /> : <SparklesIcon className="text-caramel" />}
                    {generating ? "Writing…" : "Generate with AI"}
                  </Button>
                </div>
                <Textarea
                  id="description"
                  rows={5}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  disabled={generating}
                  placeholder="What makes it special? Materials, feel, how it lives in a home."
                  className={cn(generating && "animate-pulse")}
                />
              </div>

              <Field label="Highlights" id="highlights" hint="One per line. Shown as bullets on the product page.">
                <Textarea
                  id="highlights"
                  rows={3}
                  value={highlights}
                  onChange={(e) => setHighlights(e.target.value)}
                  disabled={generating}
                  className={cn(generating && "animate-pulse")}
                />
              </Field>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Media</CardTitle>
              <CardDescription>The first image is the cover. Use the arrows to reorder.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-3 gap-3 lg:grid-cols-4">
                {media.map((src, i) => (
                  <div key={src} className="group relative aspect-4/5 overflow-hidden rounded-lg bg-muted ring-1 ring-foreground/10">
                    <Image src={src} alt="" fill sizes="200px" loading="eager" className="object-cover" />
                    {i === 0 && (
                      <span className="absolute top-2 left-2 rounded-full bg-background/90 px-2 py-0.5 text-[11px] font-medium">Cover</span>
                    )}
                    <div className="absolute inset-x-2 bottom-2 flex justify-between opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                      <div className="flex gap-1">
                        <Button type="button" size="icon-xs" variant="secondary" disabled={i === 0} onClick={() => moveMedia(i, -1)} aria-label="Move left">
                          <ChevronLeftIcon />
                        </Button>
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="secondary"
                          disabled={i === media.length - 1}
                          onClick={() => moveMedia(i, 1)}
                          aria-label="Move right"
                        >
                          <ChevronRightIcon />
                        </Button>
                      </div>
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="secondary"
                        onClick={() => setMedia((m) => m.filter((_, j) => j !== i))}
                        aria-label="Remove image"
                      >
                        <XIcon />
                      </Button>
                    </div>
                  </div>
                ))}
                {Array.from({ length: uploading }, (_, i) => (
                  <div key={i} className="flex aspect-4/5 items-center justify-center rounded-lg bg-muted ring-1 ring-foreground/10">
                    <Loader2Icon className="size-5 animate-spin text-muted-foreground" aria-label="Uploading" />
                  </div>
                ))}
                <label
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    addFiles(e.dataTransfer.files);
                  }}
                  className="flex aspect-4/5 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-foreground/20 p-3 text-center text-xs text-muted-foreground transition-colors hover:border-foreground/40 hover:bg-muted/50"
                >
                  <ImagePlusIcon className="size-5" />
                  <span>
                    <span className="font-medium text-foreground">Upload</span> or drag images
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="sr-only"
                    onChange={(e) => {
                      addFiles(e.target.files);
                      e.target.value = ""; // so picking the same file again still fires
                    }}
                  />
                </label>
              </div>

              <div className="mt-6 flex items-center gap-4 border-t pt-6">
                <div className="relative aspect-4/5 w-20 shrink-0 overflow-hidden rounded-lg bg-muted ring-1 ring-foreground/10">
                  {video ? (
                    <video key={video} src={video} muted loop autoPlay playsInline className="size-full object-cover" />
                  ) : (
                    <VideoIcon className="absolute inset-0 m-auto size-5 text-muted-foreground" />
                  )}
                </div>
                <div className="grid gap-2">
                  <div>
                    <p className="text-sm font-medium">Video</p>
                    <p className="text-xs text-muted-foreground">
                      {videoProgress !== null
                        ? `Uploading… ${videoProgress}%`
                        : video
                          ? "Plays after the images in the product gallery."
                          : "Optional. A short clip, up to 100 MB."}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <label
                      className={cn(buttonVariants({ variant: "outline", size: "xs" }), "cursor-pointer", videoProgress !== null && "pointer-events-none opacity-50")}
                    >
                      {videoProgress !== null ? <Loader2Icon className="animate-spin" /> : <VideoIcon />}
                      {video ? "Replace" : "Upload video"}
                      <input
                        type="file"
                        accept="video/*"
                        className="sr-only"
                        disabled={videoProgress !== null}
                        onChange={(e) => {
                          addVideo(e.target.files?.[0]);
                          e.target.value = "";
                        }}
                      />
                    </label>
                    {video && videoProgress === null && (
                      <Button type="button" variant="ghost" size="xs" onClick={() => setVideo("")}>
                        Remove
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Variants</CardTitle>
              <CardDescription>
                {variants.length} {variants.length === 1 ? "variant" : "variants"} · {totalStock} in stock
              </CardDescription>
              <CardAction>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setVariants((vs) => [
                      ...vs,
                      { sku: "", color: "", size: "", price: vs[0]?.price ?? "", compareAt: "", stock: "0", threshold: String(LOW_STOCK) },
                    ])
                  }
                >
                  <PlusIcon /> Add variant
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent className="px-0">
              <Table className="[&_input]:h-8">
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-4">Color</TableHead>
                    <TableHead>Size</TableHead>
                    <TableHead>SKU</TableHead>
                    <TableHead>Price</TableHead>
                    <TableHead>Compare at</TableHead>
                    <TableHead>Stock</TableHead>
                    <TableHead>Low at</TableHead>
                    <TableHead className="pr-4" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {variants.map((v, i) => (
                    <TableRow key={i} className="hover:bg-transparent">
                      <TableCell className="pl-4">
                        <Input aria-label="Color" value={v.color} placeholder="—" onChange={(e) => updateVariant(i, { color: e.target.value })} className="w-28" />
                      </TableCell>
                      <TableCell>
                        <Input aria-label="Size" value={v.size} placeholder="—" onChange={(e) => updateVariant(i, { size: e.target.value })} className="w-14" />
                      </TableCell>
                      <TableCell>
                        <Input aria-label="SKU" value={v.sku} onChange={(e) => updateVariant(i, { sku: e.target.value.toUpperCase() })} className="w-28 font-mono text-xs" />
                      </TableCell>
                      <TableCell>
                        <Input aria-label="Price" type="number" min={0} step="1" value={v.price} onChange={(e) => updateVariant(i, { price: e.target.value })} className="w-28" />
                      </TableCell>
                      <TableCell>
                        <Input aria-label="Compare-at price" type="number" min={0} step="1" value={v.compareAt} placeholder="—" onChange={(e) => updateVariant(i, { compareAt: e.target.value })} className="w-28" />
                      </TableCell>
                      <TableCell>
                        <Input aria-label="Stock" type="number" min={0} value={v.stock} onChange={(e) => updateVariant(i, { stock: e.target.value })} className="w-16" />
                      </TableCell>
                      <TableCell>
                        <Input aria-label="Low stock threshold" type="number" min={0} value={v.threshold} onChange={(e) => updateVariant(i, { threshold: e.target.value })} className="w-14" />
                      </TableCell>
                      <TableCell className="pr-4">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Remove variant"
                          disabled={variants.length === 1}
                          onClick={() => setVariants((vs) => vs.filter((_, j) => j !== i))}
                        >
                          <Trash2Icon />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Attributes</CardTitle>
              <CardDescription>Shown in the product page &ldquo;Details&rdquo; table and used by AI search.</CardDescription>
              <CardAction>
                <Button type="button" variant="outline" size="sm" onClick={() => setAttributes((a) => [...a, ["", ""]])}>
                  <PlusIcon /> Add attribute
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent className="grid gap-2">
              {attributes.map(([k, v], i) => (
                <div key={i} className="flex gap-2">
                  <Input
                    aria-label="Attribute name"
                    placeholder="Material"
                    value={k}
                    className="w-48"
                    onChange={(e) => setAttributes((a) => a.map((row, j) => (j === i ? [e.target.value, row[1]] : row)))}
                  />
                  <Input
                    aria-label="Attribute value"
                    placeholder="Solid walnut"
                    value={v}
                    onChange={(e) => setAttributes((a) => a.map((row, j) => (j === i ? [row[0], e.target.value] : row)))}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Remove attribute"
                    onClick={() => setAttributes((a) => a.filter((_, j) => j !== i))}
                  >
                    <Trash2Icon />
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        {/* ---------------- Side column ---------------- */}
        <div className="grid content-start gap-6 md:grid-cols-2 xl:grid-cols-1">
          <Card>
            <CardHeader>
              <CardTitle>Status</CardTitle>
              <CardAction>
                <ProductStatusBadge status={status} />
              </CardAction>
            </CardHeader>
            <CardContent>
              <Select items={STATUS_ITEMS} value={status} onValueChange={(v) => v && setStatus(v as ProductStatus)}>
                <SelectTrigger className="w-full" aria-label="Status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_ITEMS.map((s) => (
                    <SelectItem key={s.value} value={s.value}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="mt-2 text-xs text-muted-foreground">
                {status === "active" ? "Visible in the store and search." : status === "draft" ? "Hidden until you publish." : "Hidden; kept for order history."}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Organization</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4">
              <Field label="Category" id="category">
                <Select items={CATEGORY_ITEMS} value={category} onValueChange={(v) => v && setCategory(v)}>
                  <SelectTrigger id="category" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORY_ITEMS.map((c) => (
                      <SelectItem key={c.value} value={c.value}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Brand" id="brand">
                <Input id="brand" value={brand} onChange={(e) => setBrand(e.target.value)} />
              </Field>
              <Field label="Tags" id="tags" hint="Press Enter to add.">
                <div className="flex flex-wrap gap-1.5">
                  {tags.map((t) => (
                    <span key={t} className="inline-flex h-6 items-center gap-1 rounded-full bg-secondary pr-1 pl-2.5 text-xs">
                      {t}
                      <button
                        type="button"
                        aria-label={`Remove ${t}`}
                        onClick={() => setTags(tags.filter((x) => x !== t))}
                        className="rounded-full p-0.5 hover:bg-foreground/10"
                      >
                        <XIcon className="size-3" />
                      </button>
                    </span>
                  ))}
                </div>
                <Input
                  id="tags"
                  value={tagDraft}
                  placeholder="Add a tag"
                  onChange={(e) => setTagDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addTag();
                    }
                  }}
                />
              </Field>
            </CardContent>
          </Card>

          <Card className="md:col-span-2 xl:col-span-1">
            <CardHeader>
              <CardTitle>Search engine listing</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="rounded-lg bg-background p-3 ring-1 ring-foreground/10">
                <p className="truncate text-xs text-muted-foreground">{url}</p>
                <p className="mt-0.5 truncate text-base text-sky-900">{metaTitle || name || "Product title"}</p>
                <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                  {metaDescription || "Add a meta description to control how this product appears in search results."}
                </p>
              </div>
              <Field label="Meta title" id="meta-title" hint={`${metaTitle.length}/60`}>
                <Input id="meta-title" value={metaTitle} onChange={(e) => setMetaTitle(e.target.value)} disabled={generating} />
              </Field>
              <Field label="Meta description" id="meta-description" hint={`${metaDescription.length}/155`}>
                <Textarea
                  id="meta-description"
                  rows={3}
                  value={metaDescription}
                  onChange={(e) => setMetaDescription(e.target.value)}
                  disabled={generating}
                />
              </Field>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* ---------------- Sticky save bar ---------------- */}
      <div className="fixed right-0 bottom-0 left-60 z-30 border-t bg-background/95 backdrop-blur">
        <div className="flex h-16 items-center gap-2 px-8">
          <p className="mr-auto text-sm text-muted-foreground">{isNew ? "New product, not saved yet" : `Editing ${product.name}`}</p>
          {!isNew && status !== "archived" && (
            <AlertDialog open={archiveOpen} onOpenChange={setArchiveOpen}>
              <AlertDialogTrigger render={<Button type="button" variant="ghost" />}>
                <ArchiveIcon /> Archive
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Archive {product.name}?</AlertDialogTitle>
                  <AlertDialogDescription>
                    It will be hidden from the store and search. Past orders keep their history, and you can restore it any time.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    variant="destructive"
                    onClick={async () => {
                      await setProductStatus(product.id, "archived");
                      setStatus("archived");
                      setArchiveOpen(false);
                      toast.success("Product archived", { description: product.name });
                    }}
                  >
                    Archive
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
          <Link href="/admin/products" className={cn(buttonVariants({ variant: "outline" }))}>
            Discard
          </Link>
          <Button type="submit" disabled={saving || uploading > 0 || videoProgress !== null}>
            {saving && <Loader2Icon className="animate-spin" />}
            {isNew ? "Create product" : "Save changes"}
          </Button>
        </div>
      </div>
    </form>
  );
}
