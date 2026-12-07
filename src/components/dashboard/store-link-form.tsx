"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/client";
import { linkStoreErrorMessage } from "@/lib/supabase-errors";
import { normalizeLicenseNumber, validateLicenseNumber } from "@/lib/validation";

export function StoreLinkForm() {
  const router = useRouter();
  const [status, setStatus] = useState<{ tone: "error" | "success"; text: string }>();
  const [isPending, setIsPending] = useState(false);

  async function linkStore(formData: FormData) {
    const licenseNumber = normalizeLicenseNumber(String(formData.get("licenseNumber") ?? ""));
    const check = validateLicenseNumber(licenseNumber);
    if (!check.valid) {
      setStatus({ tone: "error", text: check.message });
      return;
    }

    setStatus(undefined);
    setIsPending(true);
    // AC3.1–3.3: the database links the store only if the licence exists and
    // no other owner has linked it.
    const { data, error } = await createClient().rpc("link_store_by_license", { p_license_number: licenseNumber });
    setIsPending(false);

    if (error) {
      setStatus({ tone: "error", text: linkStoreErrorMessage(error) });
      return;
    }

    setStatus({ tone: "success", text: `${(data as { name?: string } | null)?.name ?? "The store"} is now linked to your account.` });
    router.refresh();
  }

  return (
    <form action={linkStore} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="license-number">Store licence number</Label>
        <Input id="license-number" name="licenseNumber" required minLength={3} maxLength={48} autoComplete="off" placeholder="FB-10234" />
        <p className="text-xs text-muted-foreground">Find it on the food business licence issued to your store.</p>
      </div>
      {status && <p role={status.tone === "error" ? "alert" : "status"} aria-live="polite" className={`rounded-md border px-3 py-2 text-sm ${status.tone === "error" ? "border-destructive/20 bg-destructive/10 text-destructive" : "border-primary/20 bg-primary/10 text-primary"}`}>{status.text}</p>}
      <Button type="submit" disabled={isPending}>
        {isPending ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
        Link store
      </Button>
    </form>
  );
}
