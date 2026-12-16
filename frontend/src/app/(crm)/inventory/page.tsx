import { redirect } from "next/navigation";
import { InventoryProjectsView } from "@/features/inventory/inventory-projects-view";
import { normalizeRole } from "@/lib/permissions";
import { fetchServerSession } from "@/lib/server-api";

export const metadata = { title: "Inventory" };

export default async function InventoryPage() {
  const session = await fetchServerSession();
  if (!session) {
    redirect("/login");
  }

  const role = normalizeRole(session.user.role);
  return <InventoryProjectsView userRole={role} />;
}
