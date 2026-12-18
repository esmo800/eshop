"use client";

import { SparklesIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

// ponytail: placeholder until embeddings + hybrid search land (PLAN.md Phase 8); search is Postgres full-text for now.
export function ReindexButton() {
  return (
    <Button variant="outline" onClick={() => toast("AI search isn’t connected yet", { description: "Search uses Postgres full-text for now, so there’s nothing to reindex." })}>
      <SparklesIcon /> Reindex embeddings
    </Button>
  );
}
