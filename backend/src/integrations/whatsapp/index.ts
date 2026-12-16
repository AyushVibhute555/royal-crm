import { getEnv } from "../../config/env.js";

export type IntegrationMode = "live" | "simulated" | "not_connected";

export const whatsappAdapter = {
  mode(): IntegrationMode {
    const env = getEnv();
    if (
      env.WHATSAPP_MODE === "live" &&
      env.WHATSAPP_ACCESS_TOKEN &&
      env.WHATSAPP_PHONE_NUMBER_ID
    ) {
      return "live";
    }
    // Honestly report not_connected when WHATSAPP_MODE=simulated (simulated inbox runs locally).
    return "not_connected";
  },
};

export {
  buildWhatsappGraphPayload,
  isRecipientAllowlisted,
  normalizeAllowlistToken,
  redactWhatsappSecrets,
  sendViaWhatsappCloudApi,
  setWhatsappCloudFetchForTests,
} from "./cloud-api.js";
export {
  extractWhatsappEventKey,
  parseWhatsappWebhookPayload,
} from "./webhook-parser.js";
export { processWhatsappCloudWebhook } from "./webhook-processor.js";
export type {
  ParsedWhatsappInboundMessage,
  ParsedWhatsappStatusUpdate,
  ParsedWhatsappWebhookBatch,
} from "./webhook-parser.js";
