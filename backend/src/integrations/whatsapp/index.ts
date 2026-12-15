import { getEnv } from "../../config/env.js";

export type IntegrationMode = "live" | "simulated" | "not_connected";

export const whatsappAdapter = {
  mode(): IntegrationMode {
    return getEnv().WHATSAPP_MODE;
  },
  parseInbound(payload: unknown) {
    return { raw: payload };
  },
};
