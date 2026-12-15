import { GuardedPlaceholder } from "@/components/layout/guarded-placeholder";

export const metadata = { title: "Pipeline" };

export default function PipelinePage() {
  return (
    <GuardedPlaceholder
      route="/pipeline"
      title="Pipeline"
      description="Kanban stage board with SLA warnings, WIP totals, and booking transitions."
      milestone="M2"
    />
  );
}
