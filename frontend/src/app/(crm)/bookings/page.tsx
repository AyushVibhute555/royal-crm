import { redirect } from "next/navigation";
import { AccessRestricted } from "@/components/layout/access-restricted";
import { BookingsWorkspace } from "@/features/bookings/bookings-workspace";
import { normalizeRole } from "@/lib/permissions";
import { fetchServerSession } from "@/lib/server-api";

export const metadata = { title: "Bookings" };

export default async function BookingsPage() {
  const session = await fetchServerSession();
  if (!session) {
    redirect("/login");
  }

  const role = normalizeRole(session.user.role);
  if (role === "marketing") {
    return <AccessRestricted role={role} area="Bookings & Payments" />;
  }

  return <BookingsWorkspace userRole={role} />;
}
