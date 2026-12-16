import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { getEnv } from "../../config/env.js";
import { signMetaHubPayload } from "../../integrations/meta-leads/signature.js";
import { AuthorizationError, type AuthUserContext } from "../../middleware/authz.js";
import { recordAuditLog } from "../audit/service.js";

function assertWhatsappDemoOwner(user: AuthUserContext): string {
  const env = getEnv();
  if (!env.DEMO_MODE) {
    throw new AuthorizationError("Webhook simulators are disabled outside DEMO_MODE", 404);
  }
  if (user.role !== "owner_admin" || !user.orgId) {
    throw new AuthorizationError("Only Owner/Admin can run webhook simulators", 403);
  }
  return user.orgId;
}

export async function revealWhatsappVerifyTokenService(
  user: AuthUserContext,
  ipAddress: string | null,
) {
  if (user.role !== "owner_admin" || !user.orgId) {
    throw new AuthorizationError(
      "Only Owner/Admin can reveal the WhatsApp verify token",
      403,
    );
  }
  const env = getEnv();
  await recordAuditLog({
    orgId: user.orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "webhook_token_revealed",
    targetType: "integration",
    targetId: "whatsapp_cloud",
    ipAddress,
  });
  return { token: env.WHATSAPP_VERIFY_TOKEN ?? "" };
}

export async function dispatchSignedWhatsappWebhook(params: {
  server: FastifyInstance;
  scenario: "phone_inbound" | "bsuid_inbound" | "status_read";
  messageText?: string;
  targetWamid?: string;
}) {
  const env = getEnv();
  if (!env.META_APP_SECRET) {
    throw new AuthorizationError("META_APP_SECRET is required to sign webhooks", 400);
  }
  const nowSec = Math.floor(Date.now() / 1000);
  const suffix = randomUUID().slice(0, 8);
  const wamid = `wamid.SIM.${Date.now()}.${suffix}`;

  let value: Record<string, unknown>;
  let eventKey = wamid;

  if (params.scenario === "status_read") {
    const targetId = params.targetWamid || wamid;
    eventKey = `status:${targetId}:read:${nowSec}`;
    value = {
      messaging_product: "whatsapp",
      metadata: {
        display_phone_number: "919900000000",
        phone_number_id: env.WHATSAPP_PHONE_NUMBER_ID || "SIM-PHONE-ID",
      },
      statuses: [
        {
          id: targetId,
          status: "read",
          timestamp: String(nowSec),
          recipient_user_id: "IN.BSUID.SIM.DEMO01",
        },
      ],
    };
  } else if (params.scenario === "phone_inbound") {
    const waDigits = `91900099${String(nowSec).slice(-4)}`;
    value = {
      messaging_product: "whatsapp",
      metadata: {
        display_phone_number: "919900000000",
        phone_number_id: env.WHATSAPP_PHONE_NUMBER_ID || "SIM-PHONE-ID",
      },
      contacts: [
        {
          wa_id: waDigits,
          profile: { name: "Raghavendra Rao (Simulated WA)" },
        },
      ],
      messages: [
        {
          id: wamid,
          from: waDigits,
          timestamp: String(nowSec),
          type: "text",
          text: {
            body:
              params.messageText ||
              "Hi, please share the Airport Corridor 30x40 corner plot brochure.",
          },
        },
      ],
    };
  } else {
    const bsuid = `IN.BSUID.${suffix.toUpperCase()}`;
    value = {
      messaging_product: "whatsapp",
      metadata: {
        display_phone_number: "919900000000",
        phone_number_id: env.WHATSAPP_PHONE_NUMBER_ID || "SIM-PHONE-ID",
      },
      contacts: [
        {
          user_id: bsuid,
          profile: {
            name: `Nandini Kulkarni (BSUID ${suffix.slice(0, 4)})`,
            username: `nandini_${suffix.slice(0, 4)}`,
          },
        },
      ],
      messages: [
        {
          id: wamid,
          from_user_id: bsuid,
          timestamp: String(nowSec),
          type: "text",
          text: {
            body:
              params.messageText ||
              "Hello, exploring Royal Greens Phase 2 plots without sharing my number yet.",
          },
          referral: {
            source_type: "ad",
            headline: "Royal Greens BIAAPA Approved Plots",
            ctwa_clid: `ctwa_sim_${suffix}`,
          },
        },
      ],
    };
  }

  const webhookPayload = {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "WABA-ROYAL-SIM",
        changes: [
          {
            field: "messages",
            value,
          },
        ],
      },
    ],
  };

  const rawBuf = Buffer.from(JSON.stringify(webhookPayload), "utf8");
  const sig = signMetaHubPayload(rawBuf, env.META_APP_SECRET);

  const res = await params.server.inject({
    method: "POST",
    url: "/api/webhooks/whatsapp",
    headers: {
      "content-type": "application/json",
      "x-hub-signature-256": sig,
    },
    payload: rawBuf,
  });

  const body = res.json() as { status?: string };
  return {
    provider: "whatsapp_cloud",
    eventKey,
    status: body.status ?? String(res.statusCode),
  };
}

export async function simulateWhatsappWebhookService(
  server: FastifyInstance,
  user: AuthUserContext,
  body: {
    scenario: "phone_inbound" | "bsuid_inbound" | "status_read";
    messageText?: string;
    targetWamid?: string;
  },
  ipAddress: string | null,
) {
  const orgId = assertWhatsappDemoOwner(user);
  const ev = await dispatchSignedWhatsappWebhook({
    server,
    scenario: body.scenario,
    messageText: body.messageText,
    targetWamid: body.targetWamid,
  });

  await recordAuditLog({
    orgId,
    actorUserId: user.id,
    actorRole: user.role,
    action: "integration_simulated",
    targetType: "whatsapp_cloud",
    targetId: ev.eventKey,
    ipAddress,
    metadata: {
      scenario: body.scenario,
      provider: "whatsapp_cloud",
      status: ev.status,
    },
  });

  return {
    ok: true,
    label: "Simulated" as const,
    createdCount: 1,
    events: [ev],
  };
}
