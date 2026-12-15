import { GuardedPlaceholder } from "@/components/layout/guarded-placeholder";

export const metadata = { title: "Campaigns" };

export default function CampaignsPage() {
  return (
    <GuardedPlaceholder
      route="/campaigns"
      title="Campaigns"
      description="Meta, LinkedIn, Google, and offline campaign manager with daily spend attribution."
      milestone="M4"
    />
  );
}
