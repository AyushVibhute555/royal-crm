export const linkedinLeadsAdapter = {
  mode() {
    return "not_connected" as const;
  },
  parseInbound(payload: unknown) {
    return { raw: payload };
  },
};
