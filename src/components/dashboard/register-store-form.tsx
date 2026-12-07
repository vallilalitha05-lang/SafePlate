"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, LoaderCircle, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/client";
import { normalizeLicenseNumber, validateLicenseNumber } from "@/lib/validation";

/** Inspectors register licensed stores; owners then link them by licence number (AC3.1–3.3). */
export function RegisterStoreForm() {
  const router = useRouter();
  const [status, setStatus] = useState<{ tone: "error" | "success"; text: string }>();
  const [isPending, setIsPending] = useState(false);

  async function register(formData: FormData) {
    const licenseNumber = normalizeLicenseNumber(String(formData.get("licenseNumber") ?? ""));
    const name = String(formData.get("name") ?? "").trim();
    const address = String(formData.get("address") ?? "").trim();
    const check = validateLicenseNumber(licenseNumber);
    if (!check.valid) { setStatus({ tone: "error", text: check.message }); return; }
    if (name.length < 2 || name.length > 120) { setStatus({ tone: "error", text: "Enter a store name between 2 and 120 characters." }); return; }
    if (address.length > 240) { setStatus({ tone: "error", text: "Addresses must be 240 characters or fewer." }); return; }

    setStatus(undefined);
    setIsPending(true);
    const { error } = await createClient().rpc("register_store_license", { p_license_number: licenseNumber, p_name: name, p_address: address || null });
    setIsPending(false);
    if (error) {
      setStatus({ tone: "error", text: error.code === "23505" ? `A store is already registered under licence ${licenseNumber}.` : "We could not register that store. Please try again." });
      return;
    }
    setStatus({ tone: "success", text: `${name} is registered under licence ${licenseNumber}. Its owner can now link it to their account.` });
    router.refresh();
  }

  return <Card>
    <CardHeader><CardTitle className="flex items-center gap-2"><BadgeCheck className="h-5 w-5 text-primary" />Register a licensed store</CardTitle><CardDescription>Add a food business by its licence number. The store owner links it to their account with the same number.</CardDescription></CardHeader>
    <CardContent>
      <form action={register} className="grid gap-4 md:grid-cols-3">
        <div className="space-y-2"><Label htmlFor="register-license">Licence number</Label><Input id="register-license" name="licenseNumber" required minLength={3} maxLength={48} autoComplete="off" placeholder="FB-10234" /></div>
        <div className="space-y-2"><Label htmlFor="register-name">Store name</Label><Input id="register-name" name="name" required minLength={2} maxLength={120} placeholder="Harbor Street Bakery" /></div>
        <div className="space-y-2"><Label htmlFor="register-address">Address <span className="text-muted-foreground">(optional)</span></Label><Input id="register-address" name="address" maxLength={240} placeholder="125 Harbor Street" /></div>
        {status && <p role={status.tone === "error" ? "alert" : "status"} className={`md:col-span-3 rounded-md border px-3 py-2 text-sm ${status.tone === "error" ? "border-destructive/20 bg-destructive/10 text-destructive" : "border-primary/20 bg-primary/10 text-primary"}`}>{status.text}</p>}
        <div className="md:col-span-3"><Button type="submit" disabled={isPending}>{isPending ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}Register store</Button></div>
      </form>
    </CardContent>
  </Card>;
}
