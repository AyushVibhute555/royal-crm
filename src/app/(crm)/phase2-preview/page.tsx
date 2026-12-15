import { GuardedPlaceholder } from "@/components/layout/guarded-placeholder";

export const metadata = { title: "Phase 2 Preview" };

export default function Phase2PreviewPage() {
  return (
    <GuardedPlaceholder
      route="/phase2-preview"
      title="Phase 2 Preview"
      description="Preview, shown with sample output only. No AI calls are made in Phase 1."
      milestone="M10"
    />
  );
}
