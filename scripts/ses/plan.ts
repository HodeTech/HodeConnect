// Offline reference only. This module has no clients or credential providers.
import { canonicalize } from "json-canonicalize";
import { z } from "zod";
import {
  digest,
  reviewProfile,
  scope,
  type SesRoute,
} from "../../src/access/registry.js";
import { checkCatalog } from "../../src/messages/catalog.js";
import { sesProfile } from "../../src/delivery/ses/profile.js";
import { leaseRoute } from "../../src/messages/render.js";
import { simulatorRecipients } from "../../src/delivery/routing.js";
import { disableTrackingGrant } from "./permissions.js";

const label = z.string().regex(/^[a-z][a-z0-9-]{0,46}[a-z0-9]$/);
export const host = z
  .string()
  .max(253)
  .regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/);
const targetSchema = z.strictObject({
  application: reviewProfile,
  parent: host,
  dmarcPolicy: z.enum(["none", "quarantine", "reject"]),
  senderRole: label,
  intakeRole: label,
  topicKeyId: z.uuid(),
  maxMessages: z.int().positive().max(1000),
  budgetMicros: z.int().positive(),
});
export type Target = z.infer<typeof targetSchema>;

// Deliberately separate from the simulator dossier. No addresses in CLI output.
export function testProfile(input: unknown) {
  const app = { ...reviewProfile.parse(input), credentials: [] };
  if (app.route.type !== "ses-test" || !app.catalog) throw new Error("profile");
  checkCatalog(app.catalog, scope(app), app.from);
  return {
    profile: sesProfile(app),
    route: leaseRoute(app),
    recipientCount: app.route.allowlist.length,
    authorized: false,
  };
}

export function resources(
  r: SesRoute,
  target: Pick<Target, "intakeRole" | "senderRole" | "topicKeyId">,
  domain: string,
  from: string[],
) {
  const prefix = (service: string) =>
    `arn:aws:${service}:${r.region}:${r.account}:`;
  const topic = prefix("sns") + r.topic;
  const config = prefix("ses") + "configuration-set/" + r.configurationSet;
  const queue = prefix("sqs") + r.queue;
  const dlq = queue + "-dlq";
  const role = (name: string) => "arn:aws:iam::" + r.account + ":role/" + name;
  const policy = (...Statement: unknown[]) => ({
    Version: "2012-10-17",
    Statement,
  });
  const consume = ["sqs:ReceiveMessage", "sqs:DeleteMessage"];
  function publisher(
    Service: string,
    Action: string,
    Resource: string,
    source: string,
    ...restrictions: unknown[]
  ) {
    return policy(
      {
        Sid: "AllowBoundPublisher",
        Effect: "Allow",
        Principal: { Service },
        Action,
        Resource,
        Condition: {
          StringEquals: { "aws:SourceAccount": r.account },
          ArnEquals: { "aws:SourceArn": source },
        },
      },
      {
        Sid: "DenyOtherPublishers",
        Effect: "Deny",
        Principal: "*",
        Action,
        Resource,
        Condition: { ArnNotEquals: { "aws:SourceArn": source } },
      },
      {
        Sid: "DenyInsecureTransport",
        Effect: "Deny",
        Principal: "*",
        Action: Resource === queue ? [Action, ...consume] : Action,
        Resource,
        Condition: { Bool: { "aws:SecureTransport": "false" } },
      },
      ...restrictions,
    );
  }
  return {
    sender: {
      role: role(target.senderRole),
      policy: policy(
        {
          Effect: "Allow",
          Action: "ses:SendEmail",
          Resource: [prefix("ses") + "identity/" + domain, config],
          Condition: {
            StringEquals: { "ses:FromAddress": from },
            "ForAllValues:StringEquals": {
              "ses:Recipients": simulatorRecipients,
            },
            Null: { "ses:Recipients": "false" },
          },
        },
        disableTrackingGrant(r.region),
      ),
    },
    intake: {
      role: role(target.intakeRole),
      policy: policy({
        Effect: "Allow",
        Action: consume,
        Resource: queue,
      }),
    },
    configurationSet: {
      name: r.configurationSet,
      sendingEnabled: true,
      DeliveryOptions: { TlsPolicy: "REQUIRE" },
      engagementMetrics: "DISABLED",
      destinations: [
        {
          Enabled: true,
          MatchingEventTypes: [
            "BOUNCE",
            "COMPLAINT",
            "DELIVERY",
            "DELIVERY_DELAY",
            "REJECT",
            "RENDERING_FAILURE",
            "SEND",
          ],
          SnsDestination: { TopicArn: topic },
        },
      ],
    },
    topic: {
      arn: topic,
      KmsMasterKeyId: prefix("kms") + "key/" + target.topicKeyId,
      policy: publisher("ses.amazonaws.com", "sns:Publish", topic, config),
    },
    // Normalized publication permissions only. Administrative statements
    // and grants are separately reviewed. This is not a deployable key policy.
    kms: {
      keyArn: prefix("kms") + "key/" + target.topicKeyId,
      enabled: true,
      publication: policy({
        Sid: "AllowBoundSesPublication",
        Effect: "Allow",
        Principal: { Service: "ses.amazonaws.com" },
        Action: ["kms:GenerateDataKey*", "kms:Decrypt"],
        Resource: "*",
        Condition: {
          StringEquals: {
            "aws:SourceAccount": r.account,
            "kms:EncryptionContext:aws:sns:topicArn": topic,
          },
        },
      }),
    },
    subscription: {
      confirmed: true,
      TopicArn: topic,
      Protocol: "sqs",
      Endpoint: queue,
      RawMessageDelivery: false,
      filtered: false,
    },
    queue: {
      arn: queue,
      SqsManagedSseEnabled: true,
      VisibilityTimeout: 120,
      MessageRetentionPeriod: 86400,
      RedrivePolicy: { deadLetterTargetArn: dlq, maxReceiveCount: 5 },
      policy: publisher("sns.amazonaws.com", "sqs:SendMessage", queue, topic, {
        Sid: "DenyOtherConsumers",
        Effect: "Deny",
        Principal: "*",
        Action: consume,
        Resource: queue,
        Condition: {
          ArnNotEquals: { "aws:PrincipalArn": role(target.intakeRole) },
        },
      }),
    },
    dlq: {
      arn: dlq,
      SqsManagedSseEnabled: true,
      MessageRetentionPeriod: 345600,
      policy: policy({
        Sid: "DenyInsecureTransport",
        Effect: "Deny",
        Principal: "*",
        Action: "sqs:*",
        Resource: dlq,
        Condition: { Bool: { "aws:SecureTransport": "false" } },
      }),
      RedriveAllowPolicy: {
        redrivePermission: "byQueue",
        sourceQueueArns: [queue],
      },
    },
  };
}

export function plan(input: unknown) {
  const target = targetSchema.parse(input);
  const app = { ...target.application, credentials: [] };
  const { route, catalog } = app;
  if (
    route.type !== "ses-simulator" ||
    !catalog ||
    target.senderRole.toLowerCase() === target.intakeRole.toLowerCase() ||
    route.region.startsWith("cn-")
  )
    throw new Error("profile");
  checkCatalog(catalog, scope(app), app.from);
  const profile = sesProfile(app);
  // Order is part of the reviewed plan digest and must be independent of locale.
  const senders = Object.values(app.from)
    .filter((s): s is string => !!s)
    .sort((a, b) => {
      if (a === b) return 0;
      return a < b ? -1 : 1;
    });
  const domain = host.parse(senders[0]?.split("@")[1]);
  const mailFrom = host.parse("bounce." + domain);
  if (
    domain.length + 32 + "._domainkey.".length > 253 ||
    !domain.endsWith("." + target.parent) ||
    senders.some((s) => s.split("@")[1] !== domain) ||
    app.support?.split("@")[1]?.toLowerCase() === mailFrom
  )
    throw new Error("identity");
  const expected = resources(route, target, domain, senders);
  return {
    digest: digest(
      canonicalize({
        version: 2,
        target,
        expected,
        profile,
      }),
    ),
    profile,
    scope: scope(app),
    route: leaseRoute(app),
    domain,
    mailFrom,
    expected,
  };
}
