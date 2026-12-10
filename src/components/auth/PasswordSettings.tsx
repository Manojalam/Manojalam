"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { getVerifiedUser } from "@/lib/supabase/verified-user";
import { isSupabaseConfigured } from "@/lib/config";

export function PasswordSettings() {
  const [signedIn, setSignedIn] = useState<boolean | null>(() => isSupabaseConfigured() ? null : false);

  useEffect(() => {
    const client = createClient();
    if (!client) return;
    let active = true;
    void getVerifiedUser(client).then(({ data }) => {
      if (active) setSignedIn(!!data.user);
    }).catch(() => { if (active) setSignedIn(false); });
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
      if (active) setSignedIn(!!session?.user);
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  return <section aria-labelledby="account-settings-heading">
    <h2 id="account-settings-heading" className="mb-4 font-semibold">Account</h2>
    <div className="rounded-lg border p-4">
      <h3 className="font-medium">Password</h3>
      {signedIn === null ? <p role="status" className="mt-1 text-sm text-muted-foreground">Checking account…</p>
        : signedIn ? <>
          <p className="mt-1 text-sm text-muted-foreground">Update the password you use to sign in.</p>
          <Button asChild variant="outline" className="mt-3">
            <Link href="/auth/update-password"><KeyRound className="mr-2 h-4 w-4" />Change password</Link>
          </Button>
        </> : <>
          <p className="mt-1 text-sm text-muted-foreground">Sign in to change your account password.</p>
          <div className="mt-3 flex flex-wrap items-center gap-4">
            <Button asChild variant="outline"><Link href="/auth/sign-in?next=/app/settings">Sign in</Link></Button>
            <Link href="/auth/reset-password" className="text-sm text-primary underline">Forgot password?</Link>
          </div>
        </>}
    </div>
  </section>;
}
