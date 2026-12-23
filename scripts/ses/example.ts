import { readFileSync } from "node:fs";
import { syntheticCapacity } from "../../src/access/capacity.js";
import { type Target } from "./plan.js";
import type { Observation } from "./review.js";

// All values are fictitious. No SDK, network, credential material or registry files.
export function example(now = Date.now()) {
  const fixture = JSON.parse(
    readFileSync("contracts/catalog/examples.json", "utf8"),
  ).find((app: { project: string }) => app.project === "uptimefinch");
  const domain = "uptimefinch.example.org";
  const target: Target = {
    application: {
      ...fixture,
      environment: "staging",
      workload: "1".repeat(64),
      catalog: {
        ...fixture.catalog,
        scope: "hodetech/uptimefinch/notifier/staging",
        products: fixture.catalog.products.map((product: object) => ({
          ...product,
          owner: "hodetech/uptimefinch/notifier/staging",
        })),
      },
      capacity: {
        ...syntheticCapacity,
        provider: {
          second: 1,
          day: 100,
          concurrent: 1,
          authSlots: 0,
          monthlyMicros: 100000,
        },
      },
      sharedSafety: true,
      route: {
        type: "ses-simulator",
        account: "990000003001",
        region: "eu-central-1",
        topic: "hc-example",
        queue: "hc-intake",
        configurationSet: "hc-example",
      },
    },
    parent: "example.org",
    dmarcPolicy: "none",
    senderRole: "hc-sender",
    intakeRole: "hc-reader",
    topicKeyId: "00000000-0000-4000-8000-000000000001",
    maxMessages: 10,
    budgetMicros: 3000,
  };
  // Reviewed synthetic observation. Do not derive it from the planner under test.
  const snapshot = JSON.parse(
    readFileSync("contracts/examples/ses-observation.json", "utf8"),
  );
  const Tokens = ["a", "b", "c"].map((c) => c.repeat(32));
  const observed: Observation = {
    planDigest: snapshot.planDigest,
    observedAt: new Date(now).toISOString(),
    authorization: {
      prerequisiteReview: "DEMO-ENTRY",
      accountOwner: "DEMO-OWNER",
      independentReviewer: "DEMO-CHECK",
      recipientSource: "ses-mailbox-simulator",
      budgetApproval: "DEMO-BUDGET",
      transferApproval: "DEMO-DATA",
      independentPaging: "DEMO-PAGE",
      policyDenialTests: "DEMO-IAM",
      replyRouting: "DEMO-REPLY",
      productionDecision: "sandbox",
      expiresAt: new Date(now + 600000).toISOString(),
    },
    account: {
      id: "990000003001",
      region: "eu-central-1",
      SendingEnabled: true,
      ProductionAccessEnabled: false,
      Max24HourSend: 200,
      MaxSendRate: 1,
      remainingBudgetMicros: 10000,
    },
    identity: {
      domain,
      Policies: {},
      VerifiedForSendingStatus: true,
      FeedbackForwardingStatus: false,
      ConfigurationSetName: "hc-example",
      SigningEnabled: true,
      DkimStatus: "SUCCESS",
      SigningHostedZone: "dkim.amazonses.com",
      Tokens,
      MailFromDomain: "bounce." + domain,
      MailFromDomainStatus: "SUCCESS",
      BehaviorOnMxFailure: "REJECT_MESSAGE",
    },
    dns: {
      parent: "example.org",
      staffMxBefore: [[10, "mx.example.org"]],
      staffMxAfter: [[10, "mx.example.org"]],
      signing: Tokens.map((t) => [
        t + "._domainkey." + domain,
        t + ".dkim.amazonses.com",
      ]),
      mailFromMx: [[10, "feedback-smtp.eu-central-1.amazonses.com"]],
      mailFromSpf: ["v=spf1 include:amazonses.com ~all"],
      dmarc: ["v=DMARC1; p=none; adkim=s; aspf=r"],
    },
    bindings: snapshot.bindings,
    feedback: {
      lastCorrelatedAt: new Date(now - 30000).toISOString(),
      oldestPendingSeconds: 0,
      deadLetters: 0,
      intakeHealthy: true,
    },
  };
  return { target, observed };
}
