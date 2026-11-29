"use server";

import { redirect } from "next/navigation";

import { createServerSupabase } from "@/lib/supabase";

export type FormState = { error?: string } | undefined;

// Password sign-in. A wrong password and an unknown email get the same answer, so the form can't be
// used to test which accounts exist.
export async function signIn(_state: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  if (email === "" || password === "") return { error: "failed" };
  const supabase = await createServerSupabase();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: error.status && error.status >= 500 ? "unavailable" : "failed" };
  redirect("/second-factor");
}

// The authenticator code for a factor already set up, which turns the session two-factor (aal2).
export async function verifyCode(_state: FormState, form: FormData): Promise<FormState> {
  const factorId = String(form.get("factorId") ?? "");
  const code = String(form.get("code") ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code) || factorId === "") return { error: "wrong" };
  const supabase = await createServerSupabase();
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) return { error: "wrong" };
  redirect("/");
}

export type EnrolState = { factorId?: string; qr?: string; secret?: string; error?: string } | undefined;

// Starts setting up an authenticator: drops any half-finished setup, then makes a new TOTP factor
// and returns its QR code and key, shown once.
export async function startEnrolment(): Promise<EnrolState> {
  const supabase = await createServerSupabase();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  for (const factor of factors?.all ?? []) {
    if (factor.factor_type === "totp" && factor.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: factor.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `Authenticator ${new Date().toISOString().slice(0, 10)}` });
  if (error || !data) return { error: "failed" };
  return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}

export async function signOut(): Promise<void> {
  const supabase = await createServerSupabase();
  await supabase.auth.signOut();
  redirect("/sign-in");
}

// After 30 minutes without activity (PLAN.md section 13), the browser calls this.
export async function signOutIdle(): Promise<void> {
  const supabase = await createServerSupabase();
  await supabase.auth.signOut();
  redirect("/sign-in?idle=1");
}
