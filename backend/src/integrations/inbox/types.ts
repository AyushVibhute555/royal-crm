export type InboxChannel = "whatsapp" | "instagram" | "messenger";

export type ChannelIntegrationMode = "live" | "simulated" | "not_connected";

export interface OutboundChannelSendInput {
  orgId: string;
  conversationId: string;
  channel: InboxChannel;
  recipientPhoneE164: string | null;
  recipientWaId: string | null;
  recipientBsuid?: string | null;
  isDemoSeed: boolean;
  kind: "text" | "template";
  body: string;
  templateName?: string | null;
  language?: string | null;
}

export interface OutboundChannelSendResult {
  mode: "simulated" | "live";
  providerMessageId: string | null;
  status: "sent" | "queued" | "failed";
  sentAt: Date;
  errorCode?: string | null;
  errorMessage?: string | null;
}

export interface InboxChannelAdapter {
  readonly channel: InboxChannel;
  mode(): ChannelIntegrationMode;
  send(input: OutboundChannelSendInput): Promise<OutboundChannelSendResult>;
}
