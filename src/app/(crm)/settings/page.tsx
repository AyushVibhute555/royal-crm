import { GuardedPlaceholder } from "@/components/layout/guarded-placeholder";

export const metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <GuardedPlaceholder
      route="/settings"
      title="Settings"
      description="Teams, pipeline stages, message templates (EN/KN), SLA windows, and area units."
      milestone="M1–M10"
    />
  );
}
