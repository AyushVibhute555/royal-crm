import { ModulePlaceholder } from "@/components/layout/module-placeholder";

export const metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <ModulePlaceholder
      title="Settings"
      description="Teams, pipeline stages, message templates (EN/KN), SLA windows, and area units."
      milestone="M1–M10"
    />
  );
}
