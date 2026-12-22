// Offline reference only. This module has no clients or credential providers.
import { canonicalize } from "json-canonicalize";
import { z } from "zod";
import {
  digest,
  reviewProfile,
  scope,
  type SesRoute,
} from "../../src/access/registry.js";
import {
  catalogDigest,
  checkCatalog,
  published,
} from "../../src/messages/catalog.js";
import { evidenceRoute } from "../../src/messages/render.js";
import { simulatorRecipients } from "../../src/delivery/routing.js";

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

function resources(
  r: SesRoute,
  target: Target,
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
        Effect: "Deny",
        Principal: "*",
        Action,
        Resource,
        Condition: { ArnNotEquals: { "aws:SourceArn": source } },
      },
      {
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
      policy: policy({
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
      }),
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
    subscription: {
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
  const { route, catalog, capacity } = app;
  if (
    route.type !== "ses-simulator" ||
    app.environment !== "staging" ||
    !app.enabled ||
    !app.workload ||
    (app.from.billing && !app.accountOrigin) ||
    !app.sharedSafety ||
    !capacity ||
    !catalog ||
    target.senderRole.toLowerCase() === target.intakeRole.toLowerCase() ||
    route.region.startsWith("cn-")
  )
    throw new Error("profile");
  checkCatalog(catalog, scope(app), app.from);
  const senders = Object.values(app.from)
    .filter((s): s is string => !!s)
    .sort();
  const domain = host.parse(senders[0]?.split("@")[1]);
  const mailFrom = host.parse("bounce." + domain);
  if (
    domain.length + 32 + "._domainkey.".length > 253 ||
    !domain.endsWith("." + target.parent) ||
    senders.some((s) => s.split("@")[1] !== domain) ||
    Object.keys(app.from).some(
      (s) => !published(catalog, s as keyof typeof app.from).length,
    ) ||
    app.support?.split("@")[1]?.toLowerCase() === mailFrom
  )
    throw new Error("identity");
  const expected = resources(route, target, domain, senders);
  return {
    digest: digest(
      canonicalize({
        version: 1,
        target,
        expected,
        catalog: catalogDigest(
          catalog,
          app.from,
          app.support,
          app.accountOrigin,
          route,
        ),
      }),
    ),
    scope: scope(app),
    route: evidenceRoute(app),
    domain,
    mailFrom,
    expected,
  };
}
