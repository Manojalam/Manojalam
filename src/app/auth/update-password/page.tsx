"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthCard } from "@/components/auth/AuthCard";
import { SupabaseSetupNotice } from "@/components/layout/SupabaseSetupNotice";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/config";

export default function UpdatePasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  const configured = isSupabaseConfigured();
  const [signedIn, setSignedIn] = useState<boolean | null>(() => configured ? null : false);

  useEffect(() => {
    const client = createClient();
    if (!client) return;
    let active = true;
    void client.auth.getUser().then(({ data }) => {
      if (active) setSignedIn(!!data.user);
    }).catch(() => { if (active) setSignedIn(false); });
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
      if (active) setSignedIn(!!session?.user);
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || !signedIn) return;
    setError(null);

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }

    const supabase = createClient();
    if (!supabase) return;
    setLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        setError(error.message);
        return;
      }
      setPassword("");
      setConfirm("");
      setDone(true);
      setTimeout(() => {
        router.push("/app/settings");
        router.refresh();
      }, 1200);
    } catch {
      setError("Could not update your password. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthCard title="Change password" showGuestLink={false}>
      {!configured ? (
        <SupabaseSetupNotice />
      ) : signedIn === null ? (
        <p role="status" className="text-center text-sm text-muted-foreground">Checking account…</p>
      ) : !signedIn ? (
        <div className="space-y-4 text-center">
          <p className="text-sm text-muted-foreground">Sign in or open the link in your password reset email to set a new password.</p>
          <Button asChild className="w-full"><Link href="/auth/sign-in?next=/auth/update-password">Sign in</Link></Button>
          <Link href="/auth/reset-password" className="block text-sm text-primary underline">Send a password reset link</Link>
          <Link href="/app/settings" className="block text-sm text-primary hover:underline">Back to Settings</Link>
        </div>
      ) : done ? (
        <div role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300">
          Password updated. Redirecting…
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
              {error}
            </div>
          )}
          <div>
            <Label htmlFor="password">New password</Label>
            <Input id="password" type="password" required disabled={loading} value={password}
              onChange={(e) => setPassword(e.target.value)} className="mt-1" autoComplete="new-password"
              placeholder="At least 8 characters" />
          </div>
          <div>
            <Label htmlFor="confirm">Confirm new password</Label>
            <Input id="confirm" type="password" required disabled={loading} value={confirm}
              onChange={(e) => setConfirm(e.target.value)} className="mt-1" autoComplete="new-password" />
          </div>
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? "Updating…" : "Update password"}
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            <Link href="/app/settings" className="text-primary hover:underline">Back to Settings</Link>
          </p>
        </form>
      )}
    </AuthCard>
  );
}
