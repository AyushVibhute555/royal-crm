import { ModulePlaceholder } from "@/components/layout/module-placeholder";

export const metadata = { title: "Pipeline" };

export default function PipelinePage() {
  return (
    <ModulePlaceholder
      title="Pipeline"
      description="Kanban stage board with SLA warnings, WIP totals, and booking transitions."
      milestone="M2"
    />
  );
}
