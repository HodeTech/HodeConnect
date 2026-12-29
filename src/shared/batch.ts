export const maxItems = 8;
export const maxBytes = 32768;
// Only errors attributable to a single submission belong in a 200 response.
export const itemCodes: Readonly<Record<number, readonly string[]>> = {
  403: ["forbidden"],
  409: ["conflict", "cancelled"],
  413: ["oversized"],
  422: [
    "invalid_message",
    "invalid_asset",
    "asset_unavailable",
    "template_unavailable",
    "sender_unavailable",
    "locale_unavailable",
    "quota_request_too_large",
  ],
  429: ["quota_exceeded", "throttled"],
};
