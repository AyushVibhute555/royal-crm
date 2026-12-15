import { GuardedPlaceholder } from "@/components/layout/guarded-placeholder";

export const metadata = { title: "Integrations" };

export default function IntegrationsPage() {
  return (
    <GuardedPlaceholder
      route="/integrations"
      title="Integrations Hub"
      description="WhatsApp Cloud API, Meta Lead Ads, LinkedIn Lead Gen, CAPI, and webhook payload logs."
      milestone="M4–M5"
    />
  );
}
