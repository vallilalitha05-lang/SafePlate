"use server";

import { redirect } from "next/navigation";
import { demoAccountFor, isDemoRole, type DemoRole } from "@/lib/demo";
import { createClient } from "@/lib/supabase/server";

export type DemoSignInState = { error?: string };

/** Signs in to the shared demo account for a role, on the server. */
export async function signInAsDemo(role: DemoRole, _previous: DemoSignInState, _form: FormData): Promise<DemoSignInState> {
  if (!isDemoRole(role)) return { error: "Unknown demo account." };
  const account = demoAccountFor(role);
  if (!account) return { error: "Demo access is turned off." };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email: account.email, password: account.password });
  if (error || !data.user) return { error: "The demo account could not sign in. Check the demo settings in Vercel." };

  // Guard against a misconfigured account landing in the wrong workspace.
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", data.user.id).single();
  if (profile?.role !== role) {
    await supabase.auth.signOut();
    return { error: "The demo account has the wrong role. Check the demo settings in Vercel." };
  }

  redirect(role === "inspector" ? "/inspector" : "/owner");
}
