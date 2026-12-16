import { getEnv } from "../../config/env.js";
import { liveWhatsappChannelAdapter } from "./live-whatsapp-adapter.js";
import {
  createSimulatedChannelAdapter,
  progressSimulatedStatuses,
} from "./simulated-adapter.js";
import type { InboxChannel, InboxChannelAdapter } from "./types.js";

const simulatedAdapters: Record<InboxChannel, InboxChannelAdapter> = {
  whatsapp: createSimulatedChannelAdapter("whatsapp"),
  instagram: createSimulatedChannelAdapter("instagram"),
  messenger: createSimulatedChannelAdapter("messenger"),
};

export function getInboxChannelAdapter(
  channel: InboxChannel,
): InboxChannelAdapter {
  if (channel === "whatsapp" && getEnv().WHATSAPP_MODE === "live") {
    return liveWhatsappChannelAdapter;
  }
  return simulatedAdapters[channel];
}

export { progressSimulatedStatuses };
export type {
  ChannelIntegrationMode,
  InboxChannel,
  InboxChannelAdapter,
  OutboundChannelSendInput,
  OutboundChannelSendResult,
} from "./types.js";
