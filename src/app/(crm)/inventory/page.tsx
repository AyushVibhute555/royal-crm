import { GuardedPlaceholder } from "@/components/layout/guarded-placeholder";

export const metadata = { title: "Inventory" };

export default function InventoryPage() {
  return (
    <GuardedPlaceholder
      route="/inventory"
      title="Inventory"
      description="Interactive SVG plot boards, farm parcels, holds, bookings, and cost-sheet PDFs."
      milestone="M3"
    />
  );
}
