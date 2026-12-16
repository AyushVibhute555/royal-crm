import {
  createSimulatedChannelAdapter,
  progressSimulatedStatuses,
} from "./simulated-adapter.js";
import type { InboxChannel, InboxChannelAdapter } from "./types.js";

const adapters: Record<InboxChannel, InboxChannelAdapter> = {
  whatsapp: createSimulatedChannelAdapter("whatsapp"),
  instagram: createSimulatedChannelAdapter("instagram"),
  messenger: createSimulatedChannelAdapter("messenger"),
};

export function getInboxChannelAdapter(
  channel: InboxChannel,
): InboxChannelAdapter {
  return adapters[channel];
}

export { progressSimulatedStatuses };
export type {
  ChannelIntegrationMode,
  InboxChannel,
  InboxChannelAdapter,
  OutboundChannelSendInput,
  OutboundChannelSendResult,
} from "./types.js";
