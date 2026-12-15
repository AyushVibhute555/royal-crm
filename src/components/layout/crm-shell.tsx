"use client";

import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { UserRole } from "@/server/authz/permissions";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { SidebarNavContent } from "./app-sidebar";
import { AppTopbar, type TopbarUser } from "./app-topbar";

interface CrmShellProps {
  user: TopbarUser & { role: UserRole };
  children: ReactNode;
}

export function CrmShell({ user, children }: CrmShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex min-h-screen bg-background">
      <aside
        className={cn(
          "hidden shrink-0 border-r border-sidebar-border transition-[width] duration-150 lg:block",
          collapsed ? "w-16" : "w-64",
        )}
      >
        <div className="sticky top-0 h-screen">
          <SidebarNavContent
            role={user.role}
            collapsed={collapsed}
            showCollapseButton
            onToggleCollapse={() => setCollapsed((prev) => !prev)}
          />
        </div>
      </aside>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="p-0">
          <SheetTitle className="sr-only">CRM Navigation</SheetTitle>
          <SheetDescription className="sr-only">
            Primary navigation menu for Royal Infra Realty CRM
          </SheetDescription>
          <SidebarNavContent
            role={user.role}
            collapsed={false}
            onNavigate={() => setMobileOpen(false)}
          />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <AppTopbar user={user} onOpenMobileMenu={() => setMobileOpen(true)} />
        <main className="flex-1 p-4 md:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
