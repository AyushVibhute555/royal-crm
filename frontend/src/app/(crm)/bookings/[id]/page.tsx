import { redirect } from "next/navigation";
import { AccessRestricted } from "@/components/layout/access-restricted";
import { BookingDetailWorkspace } from "@/features/bookings/booking-detail-workspace";
import { normalizeRole } from "@/lib/permissions";
import { fetchServerSession } from "@/lib/server-api";

export const metadata = { title: "Booking Detail" };

export default async function BookingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await fetchServerSession();
  if (!session) {
    redirect("/login");
  }

  const role = normalizeRole(session.user.role);
  if (role === "marketing") {
    return <AccessRestricted role={role} area="Booking Detail" />;
  }

  const { id } = await params;
  return <BookingDetailWorkspace bookingId={id} userRole={role} />;
}
