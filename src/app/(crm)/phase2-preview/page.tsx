import { ModulePlaceholder } from "@/components/layout/module-placeholder";

export const metadata = { title: "Phase 2 Preview" };

export default function Phase2PreviewPage() {
  return (
    <ModulePlaceholder
      title="Phase 2 Preview"
      description="Preview, shown with sample output only. No AI calls are made in Phase 1."
      milestone="M10"
    />
  );
}
