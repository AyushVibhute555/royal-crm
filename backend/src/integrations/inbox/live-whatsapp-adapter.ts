import {
  buildWhatsappGraphPayload,
  isRecipientAllowlisted,
  sendViaWhatsappCloudApi,
} from "../whatsapp/index.js";
import type {
  InboxChannelAdapter,
  OutboundChannelSendInput,
  OutboundChannelSendResult,
} from "./types.js";

export const liveWhatsappChannelAdapter: InboxChannelAdapter = {
  channel: "whatsapp",
  mode() {
    return "live";
  },
  async send(
    input: OutboundChannelSendInput,
  ): Promise<OutboundChannelSendResult> {
    if (input.isDemoSeed) {
      return {
        mode: "live",
        providerMessageId: null,
        status: "failed",
        sentAt: new Date(),
        errorCode: "DEMO_CONTACT_LIVE_BLOCKED",
        errorMessage:
          "Synthetic contacts (is_demo_seed=true) must never receive live WhatsApp messages.",
      };
    }

    const allowlisted = isRecipientAllowlisted({
      phoneE164: input.recipientPhoneE164,
      waId: input.recipientWaId,
      bsuid: input.recipientBsuid ?? null,
    });
    if (!allowlisted) {
      return {
        mode: "live",
        providerMessageId: null,
        status: "failed",
        sentAt: new Date(),
        errorCode: "RECIPIENT_NOT_ALLOWLISTED",
        errorMessage:
          "Recipient is not in WHATSAPP_ALLOWLIST. Add this number or BSUID to WHATSAPP_ALLOWLIST before sending live messages.",
      };
    }

    const payload = buildWhatsappGraphPayload({
      recipientPhoneE164: input.recipientPhoneE164,
      recipientWaId: input.recipientWaId,
      recipientBsuid: input.recipientBsuid ?? null,
      kind: input.kind,
      body: input.body,
      templateName: input.templateName,
      language: input.language,
    });

    const res = await sendViaWhatsappCloudApi({ payload });
    if (!res.ok) {
      return {
        mode: "live",
        providerMessageId: null,
        status: "failed",
        sentAt: res.sentAt,
        errorCode: res.errorCode,
        errorMessage: res.errorMessage,
      };
    }

    return {
      mode: "live",
      providerMessageId: res.wamid,
      status: "sent",
      sentAt: res.sentAt,
    };
  },
};
