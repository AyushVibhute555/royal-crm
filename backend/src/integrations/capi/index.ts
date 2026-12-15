import { getEnv } from "../../config/env.js";

export const capiAdapter = {
  mode() {
    return getEnv().META_CAPI_MODE;
  },
};
