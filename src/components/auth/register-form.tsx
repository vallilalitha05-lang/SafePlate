"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { BriefcaseBusiness, ClipboardCheck, LoaderCircle, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { registrationSuccessMessage, validateEmail, validatePassword, validatePasswordMatch, validateRole } from "@/lib/validation";

type Role = "inspector" | "store_owner";

const roles = [
  { value: "inspector" as const, title: "F&B inspector", description: "Conduct inspections and review store history.", icon: ClipboardCheck },
  { value: "store_owner" as const, title: "Store owner", description: "Track your store's inspections and resolve issues.", icon: Store },
];

export function RegisterForm() {
  const router = useRouter();
  // AC1.7: no role is preselected, so the person must choose one.
  const [role, setRole] = useState<Role>();
  const [status, setStatus] = useState<{ tone: "error" | "success"; text: string }>();
  const [isPending, setIsPending] = useState(false);

  async function register(formData: FormData) {
    setStatus(undefined);
    setIsPending(true);
    const fullName = String(formData.get("fullName") ?? "").trim();
    const email = String(formData.get("email") ?? "").trim();
    const password = String(formData.get("password") ?? "");
    const confirmation = String(formData.get("confirmPassword") ?? "");
    // AC1.4–AC1.8: reject invalid input before any request reaches Supabase.
    const check = [validateRole(role), validateEmail(email), validatePassword(password), validatePasswordMatch(password, confirmation)].find((result) => !result.valid);
    if (!role || (check && !check.valid)) {
      setIsPending(false);
      setStatus({ tone: "error", text: check && !check.valid ? check.message : "Select a role." });
      return;
    }
    const supabase = createClient();
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName, role } },
    });
    setIsPending(false);
    if (error) { setStatus({ tone: "error", text: error.message }); return; }
    // AC1.3: for an email that already has an account, Supabase sends no email and answers
    // with a stand-in user that has no identities, so it can't be used to look up accounts.
    if (data.user && data.user.identities?.length === 0) {
      setStatus({ tone: "error", text: "An account with this email address already exists. Sign in instead." });
      return;
    }
    // AC1.1 / AC1.2: confirm the registration and the role it was made with.
    if (!data.session) { setStatus({ tone: "success", text: registrationSuccessMessage(role, true) }); return; }
    setStatus({ tone: "success", text: registrationSuccessMessage(role, false) });
    router.replace(role === "inspector" ? "/inspector?registered=1" : "/owner?registered=1");
    router.refresh();
  }

  return (
    <form action={register} className="space-y-6">
      <div className="space-y-3">
        <Label id="role-label">I am registering as <span className="text-destructive">(required)</span></Label>
        <div role="radiogroup" aria-labelledby="role-label" aria-required="true" className="grid gap-3 sm:grid-cols-2">
          {roles.map(({ value, title, description, icon: Icon }) => (
            <label key={value} className={cn("relative cursor-pointer rounded-lg border bg-card p-4 transition hover:border-primary/50", role === value ? "border-primary bg-accent ring-1 ring-primary" : "border-border")}>
              <input type="radio" name="role" value={value} checked={role === value} onChange={() => setRole(value)} className="sr-only" />
              <Icon className="mb-3 h-5 w-5 text-primary" aria-hidden="true" />
              <p className="font-medium text-foreground">{title}</p>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">{description}</p>
            </label>
          ))}
        </div>
      </div>
      <div className="space-y-2"><Label htmlFor="fullName">Full name</Label><Input id="fullName" name="fullName" autoComplete="name" required minLength={2} placeholder="Jordan Lee" /></div>
      <div className="space-y-2"><Label htmlFor="email">Email address</Label><Input id="email" name="email" type="email" autoComplete="email" required placeholder="you@example.com" /></div>
      <div className="space-y-2"><Label htmlFor="password">Password</Label><Input id="password" name="password" type="password" autoComplete="new-password" required minLength={8} placeholder="At least 8 characters" /><p className="text-xs text-muted-foreground">Use at least 8 characters.</p></div>
      <div className="space-y-2"><Label htmlFor="confirmPassword">Confirm password</Label><Input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" required placeholder="Re-enter your password" /></div>
      {status && <p role={status.tone === "error" ? "alert" : "status"} className={cn("rounded-md border px-3 py-2 text-sm", status.tone === "error" ? "border-destructive/20 bg-destructive/10 text-destructive" : "border-primary/20 bg-primary/10 text-primary")}>{status.text}</p>}
      <Button type="submit" className="w-full" disabled={isPending}>{isPending && <LoaderCircle className="h-4 w-4 animate-spin" />}Create account</Button>
      <p className="text-center text-xs text-muted-foreground">Your role determines the workspace and records you can access.</p>
      <p className="text-center text-sm text-muted-foreground">Already registered? <Link className="font-medium text-primary hover:underline" href="/">Sign in</Link></p>
    </form>
  );
}
