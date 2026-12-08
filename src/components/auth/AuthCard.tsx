import { APP_NAME } from "@/lib/config";
import Link from "next/link";

export function AuthCard({
  title,
  subtitle,
  children,
  showGuestLink = true,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  showGuestLink?: boolean;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-background via-background to-accent/20 p-6">
      <div className="w-full max-w-md space-y-6 rounded-2xl border bg-card p-8 shadow-sm">
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
            <span className="logo-font text-xl">म</span>
          </div>
          <div className="logo-font text-2xl tracking-tight">{APP_NAME}</div>
          <h1 className="mt-3 text-xl font-semibold">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        {children}
        {showGuestLink && <p className="text-center text-sm"><Link className="text-primary underline" href="/app">Continue without an account</Link></p>}
      </div>
    </div>
  );
}
