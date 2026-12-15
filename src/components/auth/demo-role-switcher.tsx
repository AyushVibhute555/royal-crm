"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Shield, UserCheck, Users, Megaphone } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { UserRole } from "@/server/authz/permissions";

const DEMO_ROLES: {
  role: UserRole;
  label: string;
  scope: string;
  icon: typeof Shield;
}[] = [
  {
    role: "owner_admin",
    label: "Owner / Admin",
    scope: "All leads, unmasked contacts, exports & security",
    icon: Shield,
  },
  {
    role: "manager",
    label: "Manager",
    scope: "All leads & inbox, team oversight, limited settings",
    icon: Users,
  },
  {
    role: "agent",
    label: "Agent",
    scope: "Own leads only, masked phone/email with logged Reveal",
    icon: UserCheck,
  },
  {
    role: "marketing",
    label: "Marketing",
    scope: "Campaigns, landing pages & ROI aggregates only (no PII)",
    icon: Megaphone,
  },
];

export function DemoRoleSwitcher({ nextPath }: { nextPath?: string }) {
  const router = useRouter();
  const [loadingRole, setLoadingRole] = useState<UserRole | null>(null);

  async function handleRoleSwitch(role: UserRole) {
    setLoadingRole(role);
    try {
      const response = await fetch("/api/demo/role-switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        user?: { name: string };
      };

      if (!response.ok) {
        toast.error(data.error ?? "Could not switch demo role.");
        return;
      }

      toast.success(`Signed in as ${data.user?.name ?? role}`);
      const target =
        nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//")
          ? nextPath
          : "/dashboard";
      router.push(target);
      router.refresh();
    } catch {
      toast.error("Network error while switching demo role.");
    } finally {
      setLoadingRole(null);
    }
  }

  return (
    <div className="mt-5 rounded-xl border border-border bg-card p-4 shadow-xs">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-accent">
            Demo Role Switcher
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            One-click sign-in as each Royal Infra Realty persona
          </p>
        </div>
        <span className="rounded-full border border-accent/30 bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent">
          DEMO_MODE
        </span>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {DEMO_ROLES.map((item) => {
          const Icon = item.icon;
          const isLoading = loadingRole === item.role;
          return (
            <Button
              key={item.role}
              type="button"
              variant="outline"
              disabled={loadingRole !== null}
              onClick={() => handleRoleSwitch(item.role)}
              className="h-auto flex-col items-start justify-start gap-1 px-3 py-2.5 text-left whitespace-normal"
            >
              <span className="flex w-full items-center justify-between text-xs font-semibold text-foreground">
                <span className="flex items-center gap-1.5">
                  <Icon className="h-3.5 w-3.5 text-accent" />
                  {item.label}
                </span>
                {isLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              </span>
              <span className="text-[11px] font-normal leading-snug text-muted-foreground">
                {item.scope}
              </span>
            </Button>
          );
        })}
      </div>
    </div>
  );
}
