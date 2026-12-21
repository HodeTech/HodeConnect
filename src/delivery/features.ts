import type { ProviderFeatures } from "../../contracts/provider.js";
export const features: ProviderFeatures = {
  purposes: ["authentication", "alert", "transactional"],
  events: [
    "accepted",
    "delivered",
    "delayed",
    "hard_bounce",
    "soft_bounce",
    "complaint",
    "rejected",
    "suppressed",
  ],
  maxEncodedBytes: 131072,
  maxAttachmentBytes: 0,
  supportsInlineImages: false,
  supportsOneClickUnsubscribe: false,
  canDisableTracking: true,
  canLookupAttempt: false,
  providerDedupWindowSeconds: null,
};
