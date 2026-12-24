// SES authorizes per-message tracking overrides separately, even when disabling
// tracking. This action has no resource ARN. Never combine it with SendEmail.
export function disableTrackingGrant(region: string) {
  return {
    Effect: "Allow",
    Action: "ses:ApplyTrackingConfigurationOverrides",
    Resource: "*",
    Condition: {
      StringEquals: {
        "aws:RequestedRegion": region,
        "ses:OpenTrackingEnabled": "DISABLED",
        "ses:ClickTrackingEnabled": "DISABLED",
      },
      Bool: { "aws:SecureTransport": "true" },
    },
  };
}
