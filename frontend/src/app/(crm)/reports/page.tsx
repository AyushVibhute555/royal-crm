import { fetchReport, fetchServerSession } from "@/lib/server-api";
import { ReportWorkspace } from "@/features/reports/components/report-workspace";

export const metadata = { title: "Reports" };

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ preset?: string }>;
}) {
  const params = await searchParams;
  const session = await fetchServerSession();
  const role = session?.user.role === "marketing" ? "marketing" : session?.user.role === "agent" ? "agent" : "owner";
  let preset = params.preset ?? "marketing_roi";
  if (role === "agent") preset = preset === "agent_performance" ? "agent_performance" : "agent_performance";
  if (role === "marketing" && !["marketing_roi", "funnel", "source_quality", "locality_demand"].includes(preset)) preset = "marketing_roi";
  const report = await fetchReport(preset);
  if (!report) {
    return <div className="rounded-lg border border-border p-6 text-sm text-muted-foreground">Report unavailable.</div>;
  }
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Reports &amp; Analytics</h1>
        <p className="mt-1 text-sm text-muted-foreground">Marketing ROI, funnel conversion, agent performance, source quality and inventory demand.</p>
      </div>
      <ReportWorkspace report={report} role={role} />
    </div>
  );
}
