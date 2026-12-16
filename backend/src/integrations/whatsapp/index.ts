import { getEnv } from "../../config/env.js";

export type IntegrationMode = "live" | "simulated" | "not_connected";

export const whatsappAdapter = {
  mode(): IntegrationMode {
    const env = getEnv();
    // WhatsApp Cloud API arrives in M5; honestly report not_connected until credentials & M5 go live.
    if (
      env.WHATSAPP_MODE === "live" &&
      env.WHATSAPP_ACCESS_TOKEN &&
      env.WHATSAPP_PHONE_NUMBER_ID
    ) {
      return "live";
    }
    return "not_connected";
  },
  parseInbound(payload: unknown) {
    return { raw: payload };
  },
};
