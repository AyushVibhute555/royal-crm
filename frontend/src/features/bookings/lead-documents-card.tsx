"use client";

import { FileText } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useBookingsListQuery, useLeadDocumentsQuery } from "./queries";

export function LeadBookingsAndDocsCard({
  leadId,
  onOpenCostSheet,
}: {
  leadId: string;
  onOpenCostSheet: () => void;
}) {
  const docsQuery = useLeadDocumentsQuery(leadId);
  const bookingsQuery = useBookingsListQuery({ leadId, page: 1, pageSize: 10 });

  const docs = docsQuery.data?.items ?? [];
  const leadBookings = bookingsQuery.data?.items ?? [];

  return (
    <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold text-foreground">
          <FileText className="h-3.5 w-3.5 text-primary" />
          Bookings & Documents History ({leadBookings.length} bookings, {docs.length} docs)
        </div>
        <Button type="button" size="sm" variant="outline" onClick={onOpenCostSheet}>
          Generate cost sheet PDF
        </Button>
      </div>

      {leadBookings.length > 0 && (
        <div className="space-y-1.5">
          {leadBookings.map((bk) => (
            <div
              key={bk.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded border border-border bg-card px-2.5 py-2"
            >
              <div>
                <Link
                  href={`/bookings/${bk.id}`}
                  className="font-mono font-semibold text-primary hover:underline"
                >
                  {bk.bookingNumber}
                </Link>{" "}
                • {bk.projectName} ({bk.unitLabel})
              </div>
              <Badge
                variant={bk.status === "confirmed" ? "success" : "secondary"}
                className="capitalize"
              >
                {bk.status}
              </Badge>
            </div>
          ))}
        </div>
      )}

      {docs.length === 0 ? (
        <p className="text-muted-foreground">
          No PDFs generated for this lead yet.
        </p>
      ) : (
        <div className="space-y-1.5">
          {docs.map((doc) => (
            <div
              key={doc.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded border border-border bg-card px-2.5 py-2"
            >
              <div>
                <span className="font-mono font-semibold text-foreground">
                  {doc.documentNumber}
                </span>{" "}
                • {doc.title}
                <div className="text-[11px] text-muted-foreground">
                  {doc.generatedAt.slice(0, 16).replace("T", " ")} • By{" "}
                  {doc.generatedByName ?? "CRM User"}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {doc.isSample && <Badge variant="outline">SAMPLE</Badge>}
                {doc.bookingId && (
                  <a
                    href={`/api/documents/bookings/${doc.bookingId}/acknowledgement`}
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium text-primary hover:underline"
                  >
                    Open Ack PDF
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
