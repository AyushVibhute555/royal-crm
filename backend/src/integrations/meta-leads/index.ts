export const metaLeadsAdapter = {
  mode() {
    return "simulated" as const;
  },
  parseInbound(payload: unknown) {
    return { raw: payload };
  },
};
