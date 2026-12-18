"use client";

import { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { StarIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { deleteAccount } from "@/server/account";
import { submitReview } from "@/server/reviews";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { authClient } from "@/lib/auth/client";
import { cn } from "@/lib/utils";

export function ProfileForm({ name, email }: { name: string; email: string }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaving(true);
        try {
          await authClient.updateUser({ name: String(new FormData(e.currentTarget).get("name")).trim() });
          toast.success("Profile updated");
          router.refresh();
        } catch {
          toast.error("Couldn’t save your profile. Please try again.");
        } finally {
          setSaving(false);
        }
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="name">Full name</Label>
        <Input id="name" name="name" defaultValue={name} autoComplete="name" required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input id="email" type="email" defaultValue={email} readOnly className="bg-muted/60 text-muted-foreground" />
        <p className="text-xs text-muted-foreground">Your email is tied to how you sign in, so it can’t be changed here.</p>
      </div>
      <Button type="submit" className="rounded-full px-5" disabled={saving}>
        {saving ? "Saving…" : "Save changes"}
      </Button>
    </form>
  );
}

export function DeleteAccountDialog() {
  const [deleting, setDeleting] = useState(false);
  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="destructive" className="rounded-full px-5" />}>
        Delete account
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete your account?</AlertDialogTitle>
          <AlertDialogDescription>
            This permanently deletes your profile, cart, wishlist, reviews and AI conversations. Past orders are kept
            for our accounting records but will no longer be linked to you. This can’t be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep my account</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={deleting}
            onClick={async () => {
              setDeleting(true);
              try {
                await deleteAccount();
                // Full load on purpose: drops every signed-in page the client router has cached.
                // eslint-disable-next-line @next/next/no-location-assign-relative-destination
                location.assign("/");
              } catch {
                setDeleting(false);
                toast.error("Couldn’t delete your account. Please try again.");
              }
            }}
          >
            {deleting ? "Deleting…" : "Delete my account"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function ReviewDialog({ product }: { product: { slug: string; name: string; image: string } }) {
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(5);
  const [pending, setPending] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm" className="rounded-full" />}>Write a review</DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading text-2xl font-medium">Write a review</DialogTitle>
          <DialogDescription>Reviews from verified purchases appear on the product page right away.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            setPending(true);
            const { error } = await submitReview({ slug: product.slug, rating, title: String(form.get("title")), body: String(form.get("body")) }).catch(() => ({
              error: "Something went wrong. Please try again.",
            }));
            setPending(false);
            if (error) return void toast.error(error);
            setOpen(false);
            toast.success("Thanks for your review", { description: `It’s now live on ${product.name}.` });
          }}
        >
          <div className="flex items-center gap-3 rounded-xl border bg-card p-2">
            <span className="relative size-12 overflow-hidden rounded-lg bg-muted">
              <Image src={product.image} alt="" fill sizes="48px" className="object-cover" />
            </span>
            <span className="text-sm">
              <span className="block font-medium">{product.name}</span>
              <span className="text-xs text-muted-foreground">Verified purchase</span>
            </span>
          </div>
          <div className="space-y-2">
            <Label>Your rating</Label>
            <div role="radiogroup" aria-label="Rating" className="flex gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={rating === n}
                  aria-label={`${n} star${n > 1 ? "s" : ""}`}
                  onClick={() => setRating(n)}
                  className="rounded p-0.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <StarIcon className={cn("size-6 text-caramel", n <= rating && "fill-caramel")} />
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="review-title">Title</Label>
            <Input id="review-title" name="title" maxLength={120} placeholder="Sum it up in a few words" required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="review-body">Review</Label>
            <Textarea id="review-body" name="body" rows={4} maxLength={4000} placeholder="How does it look, feel and wear?" required />
          </div>
          <DialogFooter>
            <Button type="submit" className="rounded-full px-5" disabled={pending}>
              {pending ? "Posting…" : "Post review"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
