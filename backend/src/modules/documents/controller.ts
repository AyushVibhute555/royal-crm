import type { FastifyReply, FastifyRequest } from "fastify";
import type { z } from "zod";
import { getClientIp } from "../../middleware/audit.js";
import { requireSession } from "../../middleware/session.js";
import type {
  bookingDocParamsSchema,
  costSheetBodySchema,
  downloadQuerySchema,
  leadDocsParamsSchema,
  projectDocParamsSchema,
} from "./schemas.js";
import {
  generateBookingAckPdfService,
  generateCostSheetPdfService,
  generateSampleProjectDocPdfService,
  listLeadDocumentsService,
} from "./service.js";

function sendPdfReply(
  reply: FastifyReply,
  pdfBuffer: Buffer,
  filename: string,
  download: boolean,
) {
  return reply
    .header("Content-Type", "application/pdf")
    .header("Cache-Control", "no-store")
    .header(
      "Content-Disposition",
      `${download ? "attachment" : "inline"}; filename="${filename}"`,
    )
    .status(200)
    .send(pdfBuffer);
}

export async function handleGenerateCostSheet(
  request: FastifyRequest<{
    Body: z.infer<typeof costSheetBodySchema>;
    Querystring: z.infer<typeof downloadQuerySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const { viewModel, pdfBuffer } = await generateCostSheetPdfService(
    session.user,
    request.body,
    getClientIp(request),
  );
  return sendPdfReply(
    reply,
    pdfBuffer,
    viewModel.meta.filename,
    Boolean(request.query.download),
  );
}

export async function handleGenerateBookingAck(
  request: FastifyRequest<{
    Params: z.infer<typeof bookingDocParamsSchema>;
    Querystring: z.infer<typeof downloadQuerySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const { viewModel, pdfBuffer } = await generateBookingAckPdfService(
    session.user,
    request.params.bookingId,
    getClientIp(request),
  );
  return sendPdfReply(
    reply,
    pdfBuffer,
    viewModel.meta.filename,
    Boolean(request.query.download),
  );
}

export async function handleGenerateProjectSampleDoc(
  request: FastifyRequest<{
    Params: z.infer<typeof projectDocParamsSchema>;
    Querystring: z.infer<typeof downloadQuerySchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const { viewModel, pdfBuffer } = await generateSampleProjectDocPdfService(
    session.user,
    request.params.projectId,
    request.params.kind,
    getClientIp(request),
  );
  return sendPdfReply(
    reply,
    pdfBuffer,
    viewModel.meta.filename,
    Boolean(request.query.download),
  );
}

export async function handleListLeadDocuments(
  request: FastifyRequest<{
    Params: z.infer<typeof leadDocsParamsSchema>;
  }>,
  reply: FastifyReply,
) {
  const session = await requireSession(request);
  const result = await listLeadDocumentsService(
    session.user,
    request.params.leadId,
  );
  return reply.status(200).send(result);
}
