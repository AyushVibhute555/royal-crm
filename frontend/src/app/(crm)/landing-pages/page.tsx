import { GuardedPlaceholder } from "@/components/layout/guarded-placeholder";

export const metadata = { title: "Landing Pages" };

export default function LandingPagesPage() {
  return (
    <GuardedPlaceholder
      route="/landing-pages"
      title="Landing Pages"
      description="Bilingual EN/KN landing page builder, QR codes, and real lead capture forms."
      milestone="M4"
    />
  );
}
