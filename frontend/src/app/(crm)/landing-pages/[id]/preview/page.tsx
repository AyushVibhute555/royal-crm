import { notFound, redirect } from "next/navigation";
import { AccessRestricted } from "@/components/layout/access-restricted";
import { PublicLandingRenderer } from "@/features/landing-pages/public-landing-renderer";
import { normalizeRole } from "@/lib/permissions";
import { createServerApiClient, fetchServerSession } from "@/lib/server-api";

export const metadata = { title: "Draft Preview" };

export default async function LandingPageDraftPreview({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await fetchServerSession();
  if (!session) {
    redirect("/login");
  }

  const role = normalizeRole(session.user.role);
  if (role === "agent") {
    return <AccessRestricted role={role} area="Landing Page Preview" />;
  }

  const { id } = await params;
  const client = await createServerApiClient();
  const { data, response } = await client.GET("/api/landing-pages/{id}/preview", {
    params: { path: { id } },
  });

  if (!response.ok || !data) {
    notFound();
  }

  return <PublicLandingRenderer data={data} />;
}
