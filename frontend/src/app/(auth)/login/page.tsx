import { redirect } from "next/navigation";
import { ShieldCheck, LockKeyhole, Building2 } from "lucide-react";
import {
  fetchServerPublicConfig,
  fetchServerSession,
} from "@/lib/server-api";
import { BrandLogo } from "@/components/layout/brand-logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { DemoRoleSwitcher } from "@/features/auth/components/demo-role-switcher";
import { LoginForm } from "@/features/auth/components/login-form";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const session = await fetchServerSession();
  if (session) {
    redirect("/dashboard");
  }

  const params = await searchParams;
  const config = await fetchServerPublicConfig();
  const demoMode = config.demoMode;

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden flex-col justify-between bg-[#292722] p-10 text-[#f2efe8] lg:flex">
        <div className="flex items-center justify-between">
          <BrandLogo />
          <span className="rounded-full border border-[#c9a456]/40 bg-[#c9a456]/10 px-3 py-1 text-xs font-medium text-[#c9a456]">
            Phase 1 · Private CRM
          </span>
        </div>

        <div className="max-w-md space-y-6">
          <h1 className="text-3xl font-semibold tracking-tight text-white">
            Own every lead, site visit, and plot booking under one roof.
          </h1>
          <p className="text-sm leading-relaxed text-[#c6c0b4]">
            Purpose-built for Royal Infra Realty across Bengaluru, Mysuru, Gadag,
            and Gundlupet. Server-enforced contact masking, immutable audit logs,
            and real-time campaign attribution.
          </p>

          <div className="grid gap-3 pt-2 text-xs text-[#dfd9cc]">
            <div className="flex items-start gap-3 rounded-lg border border-[#3a3730] bg-[#312f29]/70 p-3">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#c9a456]" />
              <div>
                <p className="font-medium text-white">
                  Zero third-party lead leakage
                </p>
                <p className="mt-0.5 text-[#a9a295]">
                  Role-scoped queries, masked phone numbers for agents, and logged
                  number reveals.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3 rounded-lg border border-[#3a3730] bg-[#312f29]/70 p-3">
              <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-[#c9a456]" />
              <div>
                <p className="font-medium text-white">
                  Plots &amp; farm parcels in sync
                </p>
                <p className="mt-0.5 text-[#a9a295]">
                  Live hold timers, payment milestones, and RERA-aware WhatsApp
                  messaging.
                </p>
              </div>
            </div>
          </div>
        </div>

        <p className="text-xs text-[#9e978b]">
          Royal Infra Realty · Internal Lead Operations Platform
        </p>
      </div>

      <div className="flex flex-col justify-between bg-background p-6 sm:p-10">
        <div className="flex items-center justify-between">
          <div className="lg:hidden">
            <BrandLogo invert />
          </div>
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </div>

        <div className="mx-auto w-full max-w-sm">
          <Card>
            <CardHeader>
              <div className="mb-1 flex items-center gap-2 text-xs font-medium text-accent">
                <LockKeyhole className="h-3.5 w-3.5" />
                <span>Authorized team access</span>
              </div>
              <CardTitle className="text-xl">Sign in to your workspace</CardTitle>
              <CardDescription>
                Enter your Royal Infra Realty credentials to continue.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <LoginForm nextPath={params.next} />
            </CardContent>
          </Card>
          {demoMode && <DemoRoleSwitcher nextPath={params.next} />}
          <p className="mt-4 text-center text-xs text-muted-foreground">
            Public registration is disabled. Contact your workspace administrator
            for account access.
          </p>
        </div>

        <div className="text-center text-xs text-muted-foreground">
          All sign-in attempts are rate-limited and monitored.
        </div>
      </div>
    </div>
  );
}
