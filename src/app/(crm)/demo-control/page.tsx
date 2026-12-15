import { GuardedPlaceholder } from "@/components/layout/guarded-placeholder";

export const metadata = { title: "Demo Control" };

export default function DemoControlPage() {
  return (
    <GuardedPlaceholder
      route="/demo-control"
      title="Demo Control Panel"
      description="Lead simulators, time scaling, agent resigns scenario, and Presenter mode."
      milestone="M10"
    />
  );
}
