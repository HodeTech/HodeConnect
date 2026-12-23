// Byte identity of the v1 protocol (ASCII, public). Independent of the
// product name. Changing it would strand existing payloads, revocations,
// safety tags and intent keys. Keep the original scope assertion enforceable.
export const v1Namespace = Buffer.from("686f64656d61696c", "hex").toString(
  "ascii",
);
export const previousScopeHeader = "x-" + v1Namespace + "-expected-scope";
export const scopeHeader = "x-hodeconnect-expected-scope";
