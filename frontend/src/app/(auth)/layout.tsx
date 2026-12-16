import type { ReactNode } from "react";
import { CrmProviders } from "@/components/providers";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return <CrmProviders>{children}</CrmProviders>;
}
