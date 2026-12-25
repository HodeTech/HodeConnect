// AWS CLI browser sign-in belongs only to the local supervisor. Neither the API
// nor the panel receives the CLI environment or any AWS credentials.
import { execFile } from "node:child_process";
import { isDeepStrictEqual, promisify } from "node:util";
import { fingerprint } from "../../dist/src/platform/plan.js";
import { resources } from "../../dist/scripts/ses/plan.js";
import { sessionFolder } from "./setup.mjs";
import { existsSync, writeFileSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { disableTrackingGrant } from "../../dist/scripts/ses/permissions.js";
import { testMailbox } from "../../dist/src/delivery/routing.js";
import { queueUrl } from "../../dist/src/delivery/ses/events.js";
const run = promisify(execFile);
export const awsBinary = [
  "/usr/local/bin/aws",
  "/usr/bin/aws",
  "/opt/homebrew/bin/aws",
].find(existsSync);
export const state = join(process.cwd(), ".local", "amazon");
export const config = join(homedir(), ".aws", "hodeconnect");
export const awsEnv = {
  PATH: "/usr/bin:/bin:/usr/local/bin:/opt/homebrew/bin",
  HOME: homedir(),
  AWS_CONFIG_FILE: join(config, "config"),
  AWS_SHARED_CREDENTIALS_FILE: "/dev/null",
  AWS_LOGIN_CACHE_DIRECTORY: join(config, "login"),
  AWS_EC2_METADATA_DISABLED: "true",
  AWS_IGNORE_CONFIGURED_ENDPOINT_URLS: "true",
  AWS_RETRY_MODE: "standard",
  AWS_MAX_ATTEMPTS: "3",
  AWS_PAGER: "",
  AWS_CLI_AUTO_PROMPT: "off",
};
const region = "eu-north-1";
export const awsOptions = ["--profile", "hodeconnect", "--region", region];
async function aws(...args) {
  try {
    const { stdout } = await run(
      awsBinary,
      [...args, ...awsOptions, "--output", "json"],
      { env: awsEnv, timeout: 20000 },
    );
    return JSON.parse(stdout);
  } catch (error) {
    const stderr = typeof error?.stderr === "string" ? error.stderr : "";
    let hint = "Bağlantı veya yanıt denetlenemedi.";
    if (!awsBinary || error.code === "ENOENT") hint = "AWS CLI bulunamadı.";
    else if (/Throttl|TooManyRequests/.test(stderr))
      hint = "İstek sıklığı sınırı aşıldı.";
    else if (/AccessDenied|Unauthorized/.test(stderr))
      hint = "İşlem yetkisini kontrol edin.";
    else if (/Expired|login|credentials/i.test(stderr))
      hint = "Oturum için pnpm sandbox:login çalıştırın.";
    throw new Error("AWS " + args.slice(0, 2).join(" ") + " · " + hint);
  }
}
export async function sandboxReady(call = aws) {
  const status = await call("sesv2", "get-account");
  return (
    status.ProductionAccessEnabled === false &&
    status.SendingEnabled === true &&
    status.EnforcementStatus === "HEALTHY" &&
    status.SendQuota?.Max24HourSend - status.SendQuota?.SentLast24Hours >= 1 &&
    status.SendQuota?.MaxSendRate >= 1
  );
}
// Read-only account/identity snapshot. No role assumption or delivery permission.
export async function mailStatus(
  domains,
  call = aws,
  expected = process.env.HC_EXPECTED_AWS_ACCOUNT,
) {
  if (
    !domains.length ||
    domains.length > 10 ||
    !domains.every(
      (domain) =>
        domain.length <= 253 &&
        /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain),
    )
  )
    throw new Error(
      "Bir ila on gönderici alan adı girin. Örnek · pnpm mail:status example.org",
    );
  requireCheck(
    /^\d{12}$/.test(expected ?? "") &&
      (await call("sts", "get-caller-identity")).Account === expected,
    "HC_EXPECTED_AWS_ACCOUNT",
  );
  const account = await call("sesv2", "get-account");
  const identities = [];
  for (const domain of new Set(domains)) {
    const identity = await call(
      "sesv2",
      "get-email-identity",
      "--email-identity",
      domain,
    );
    identities.push({
      domain,
      verified: identity.VerifiedForSendingStatus === true,
      dkim:
        identity.DkimAttributes?.SigningEnabled === true &&
        identity.DkimAttributes.Status === "SUCCESS",
      mailFrom:
        identity.MailFromAttributes?.MailFromDomain === "bounce." + domain &&
        identity.MailFromAttributes.MailFromDomainStatus === "SUCCESS" &&
        identity.MailFromAttributes.BehaviorOnMxFailure === "REJECT_MESSAGE",
    });
  }
  const review = account.Details?.ReviewDetails?.Status;
  return {
    region,
    sending: account.SendingEnabled === true,
    healthy: account.EnforcementStatus === "HEALTHY",
    productionAccess: account.ProductionAccessEnabled === true,
    review: ["PENDING", "GRANTED", "DENIED", "FAILED"].includes(review)
      ? review
      : "UNKNOWN",
    identities,
  };
}
function requireCheck(ok, name) {
  if (!ok) throw new Error("AWS kontrolü başarısız · " + name);
}
// SES returns a service token. SNS uses the CLI paginator. Refuse cyclic inventories.
async function inventory(
  call,
  service,
  command,
  field,
  tokenOption,
  ...params
) {
  const rows = [],
    seen = new Set();
  let token;
  do {
    const page = await call(
      service,
      command,
      ...params,
      ...(token ? [tokenOption, token] : []),
    );
    requireCheck(Array.isArray(page?.[field]), "liste biçimi");
    rows.push(...page[field]);
    token = page.NextToken;
    requireCheck(
      !token ||
        (typeof token === "string" && !seen.has(token) && seen.size < 20),
      "liste sınırı",
    );
    seen.add(token);
  } while (token);
  return rows;
}
function policyMatches(raw, expected) {
  try {
    const policy = JSON.parse(raw);
    return (
      policy.Version === expected.Version &&
      policy.Statement.length === expected.Statement.length &&
      policy.Statement.every(
        (x) => typeof x.Sid === "string" && x.Sid.length > 0,
      ) &&
      new Set(policy.Statement.map((x) => x.Sid)).size ===
        policy.Statement.length &&
      expected.Statement.every(({ Sid, ...want }) =>
        policy.Statement.some(({ Sid, ...actual }) =>
          isDeepStrictEqual(actual, want),
        ),
      )
    );
  } catch {
    return false;
  }
}
async function verifyResources(
  call,
  r,
  bindings,
  domain,
  sender,
  { topic, source, dead },
) {
  const key = topic.KmsMasterKeyId;
  const metadata = await call("kms", "describe-key", "--key-id", key);
  const expected = resources(
    r,
    { ...bindings, topicKeyId: metadata.KeyMetadata?.KeyId },
    domain,
    [sender],
  );
  requireCheck(
    metadata.KeyMetadata?.KeyState === "Enabled" &&
      metadata.KeyMetadata.Arn === expected.kms.keyArn &&
      metadata.KeyMetadata.AWSAccountId === r.account,
    "SNS anahtarı",
  );
  requireCheck(
    policyMatches(topic.Policy, expected.topic.policy) &&
      policyMatches(source.Policy, expected.queue.policy) &&
      policyMatches(dead.Policy, expected.dlq.policy),
    "yayıncı ve kuyruk politikaları",
  );
  requireCheck(
    isDeepStrictEqual(
      JSON.parse(dead.RedriveAllowPolicy || "{}"),
      expected.dlq.RedriveAllowPolicy,
    ),
    "DLQ kaynak kuyruğu",
  );
}
function recipientInventory(identities, bindings) {
  // Keep the verified inventory private and session-bound. Never interpolate
  // an untrusted IAM pattern or policy variable from an email local part.
  const addresses = new Set(),
    domains = new Set();
  for (const item of identities) {
    const name = item.IdentityName;
    if (
      item.VerificationStatus !== "SUCCESS" ||
      typeof name !== "string" ||
      /[`$*?{}]/.test(name)
    )
      continue;
    if (
      item.IdentityType === "EMAIL_ADDRESS" &&
      testMailbox(name) &&
      (bindings.addresses === undefined || bindings.addresses.includes(name))
    )
      addresses.add(name);
    if (
      item.IdentityType === "DOMAIN" &&
      /^[a-zA-Z0-9.-]+$/.test(name) &&
      bindings.domains?.includes(name.toLowerCase()) &&
      testMailbox("test@" + name)
    )
      domains.add(name.toLowerCase());
  }
  const recipients = [
    ...addresses,
    ...Array.from(domains, (name) => "*@" + name),
  ];
  requireCheck(
    recipients.length > 0,
    "SES doğrulaması tamamlanmış alıcı veya alan adı",
  );
  const canonical = (address) =>
    addresses.has(address)
      ? address
      : address.replace(/@[^@]+$/, (part) => part.toLowerCase());
  const verified = (address) =>
    testMailbox(address) &&
    (addresses.has(address) ||
      domains.has(address.split("@")[1]?.toLowerCase() ?? ""));
  return { addresses, domains, recipients, verified, canonical };
}
// Measure from the start of each inventory, including startup and request latency.
export function reviewWindow(lastCheck, now = performance.now()) {
  const age = now - lastCheck;
  return { delay: Math.max(0, 60000 - age), fresh: age < 90000 };
}
export async function checkAWS(app, bindings, call = aws) {
  const r = app.route,
    sender = app.from.alerts,
    domain = sender.split("@")[1];
  requireCheck(
    r.type === "ses-sandbox" && r.region === "eu-north-1",
    "sandbox profili",
  );
  const account = await call("sts", "get-caller-identity");
  requireCheck(account.Account === r.account, "hesap");
  const ses = "arn:aws:ses:" + r.region + ":" + r.account + ":";
  const sqs = "arn:aws:sqs:" + r.region + ":" + r.account + ":" + r.queue;
  const topic = "arn:aws:sns:" + r.region + ":" + r.account + ":" + r.topic;
  const [
    status,
    identity,
    configuration,
    events,
    queue,
    dlq,
    stack,
    identities,
    topicStatus,
  ] = await Promise.all([
    call("sesv2", "get-account"),
    call("sesv2", "get-email-identity", "--email-identity", domain),
    call(
      "sesv2",
      "get-configuration-set",
      "--configuration-set-name",
      r.configurationSet,
    ),
    call(
      "sesv2",
      "get-configuration-set-event-destinations",
      "--configuration-set-name",
      r.configurationSet,
    ),
    call(
      "sqs",
      "get-queue-attributes",
      "--queue-url",
      queueUrl(r),
      "--attribute-names",
      "All",
    ),
    call(
      "sqs",
      "get-queue-attributes",
      "--queue-url",
      queueUrl(r) + "-dlq",
      "--attribute-names",
      "All",
    ),
    call("cloudformation", "describe-stacks", "--stack-name", bindings.stack),
    inventory(
      call,
      "sesv2",
      "list-email-identities",
      "EmailIdentities",
      "--next-token",
    ),
    call("sns", "get-topic-attributes", "--topic-arn", topic),
  ]);
  const current = stack.Stacks?.[0];
  requireCheck(
    ["CREATE_COMPLETE", "UPDATE_COMPLETE"].includes(current?.StackStatus) &&
      ["DispatchEnabled", "SandboxRecipients"].every((key) =>
        current.Parameters.some(
          (p) => p.ParameterKey === key && p.ParameterValue === "true",
        ),
      ),
    "test gönderici rolü kapalı veya yığın hazır değil",
  );
  requireCheck(
    status.ProductionAccessEnabled === false &&
      status.SendingEnabled === true &&
      status.SendQuota?.Max24HourSend - status.SendQuota?.SentLast24Hours >=
        1 &&
      status.SendQuota.MaxSendRate >= 1 &&
      status.EnforcementStatus === "HEALTHY",
    "Stockholm sandbox durumu, gönderim veya kota",
  );
  const { addresses, domains, recipients, verified, canonical } =
    recipientInventory(identities, bindings);
  requireCheck(
    topicStatus.Attributes?.TopicArn === topic &&
      topicStatus.Attributes.KmsMasterKeyId,
    "şifreli SNS konusu",
  );
  requireCheck(
    Object.keys(identity.Policies ?? {}).length === 0 &&
      identity.VerifiedForSendingStatus === true &&
      identity.FeedbackForwardingStatus === false &&
      identity.ConfigurationSetName === r.configurationSet &&
      identity.MailFromAttributes?.MailFromDomain === "bounce." + domain &&
      identity.MailFromAttributes.BehaviorOnMxFailure === "REJECT_MESSAGE" &&
      identity.DkimAttributes?.Status === "SUCCESS" &&
      identity.DkimAttributes.SigningEnabled === true &&
      identity.MailFromAttributes?.MailFromDomainStatus === "SUCCESS",
    "gönderici, DKIM veya MAIL FROM",
  );
  requireCheck(
    configuration.SendingOptions?.SendingEnabled === true &&
      configuration.DeliveryOptions?.TlsPolicy === "REQUIRE" &&
      !configuration.TrackingOptions &&
      configuration.VdmOptions?.DashboardOptions?.EngagementMetrics ===
        "DISABLED",
    "SES yapılandırması",
  );
  const destinations = events.EventDestinations?.filter((x) => x.Enabled);
  requireCheck(
    destinations?.length === 1 &&
      destinations[0].SnsDestination?.TopicArn === topic &&
      ["SEND", "DELIVERY", "BOUNCE", "COMPLAINT", "REJECT"].every((kind) =>
        destinations[0].MatchingEventTypes.includes(kind),
      ) &&
      !destinations[0].MatchingEventTypes.some((kind) =>
        ["OPEN", "CLICK"].includes(kind),
      ),
    "SES → SNS",
  );
  const source = queue.Attributes,
    dead = dlq.Attributes;
  const redrive = JSON.parse(source?.RedrivePolicy || "{}");
  requireCheck(
    source?.QueueArn === sqs &&
      Number(source.VisibilityTimeout) === 120 &&
      Number(source.MessageRetentionPeriod) === 86400 &&
      Number(dead?.MessageRetentionPeriod) === 345600 &&
      Number(redrive.maxReceiveCount) === 5 &&
      source.SqsManagedSseEnabled === "true" &&
      dead?.QueueArn === sqs + "-dlq" &&
      dead.SqsManagedSseEnabled === "true" &&
      redrive.deadLetterTargetArn === dead.QueueArn &&
      [
        "ApproximateNumberOfMessages",
        "ApproximateNumberOfMessagesNotVisible",
        "ApproximateNumberOfMessagesDelayed",
      ].every((k) => dead[k] === "0"),
    "test kuyruğu veya DLQ",
  );
  await verifyResources(call, r, bindings, domain, sender, {
    topic: topicStatus.Attributes,
    source,
    dead,
  });
  const subscriptions = await inventory(
    call,
    "sns",
    "list-subscriptions-by-topic",
    "Subscriptions",
    "--starting-token",
    "--topic-arn",
    topic,
  );
  const allowedQueues = new Set([
    sqs,
    ...(bindings.companions ?? []).map(
      (q) => "arn:aws:sqs:" + r.region + ":" + r.account + ":" + q,
    ),
  ]);
  requireCheck(
    subscriptions.length === allowedQueues.size &&
      subscriptions.every(
        (x) =>
          x.Protocol === "sqs" &&
          x.SubscriptionArn?.startsWith(topic + ":") &&
          allowedQueues.delete(x.Endpoint),
      ),
    "SNS abonelikleri",
  );
  const connections = subscriptions.filter(
    (x) => x.Protocol === "sqs" && x.Endpoint === sqs,
  );
  requireCheck(
    connections?.length === 1 &&
      connections[0].SubscriptionArn.startsWith(topic + ":"),
    "SNS → test SQS",
  );
  const { Attributes: sub } = await call(
    "sns",
    "get-subscription-attributes",
    "--subscription-arn",
    connections[0].SubscriptionArn,
  );
  requireCheck(
    sub?.RawMessageDelivery === "false" &&
      !sub?.FilterPolicy &&
      sub?.Endpoint === sqs &&
      sub.TopicArn === topic,
    "SNS olay biçimi",
  );
  // Recheck the deployed role and restrict both temporary sessions again.
  const inspect = (cmd) => call("iam", cmd, "--role-name", bindings.senderRole);
  const [{ Role }, inline, attached] = await Promise.all([
    inspect("get-role"),
    inspect("list-role-policies"),
    inspect("list-attached-role-policies"),
  ]);
  requireCheck(
    Role?.Arn ===
      "arn:aws:iam::" + r.account + ":role/" + bindings.senderRole &&
      Role.AssumeRolePolicyDocument &&
      fingerprint({
        trust: Role.AssumeRolePolicyDocument,
        boundary: Role.PermissionsBoundary ?? null,
      }) === bindings.senderTrust &&
      !inline.IsTruncated &&
      !attached.IsTruncated &&
      isDeepStrictEqual(inline.PolicyNames, [bindings.policy]) &&
      isDeepStrictEqual(attached.AttachedPolicies, []),
    "gönderici rolü ve güven kararı",
  );
  const policy = await call(
    "iam",
    "get-role-policy",
    "--role-name",
    bindings.senderRole,
    "--policy-name",
    bindings.policy,
  );
  const rules = policy.PolicyDocument?.Statement;
  const resources = [
    ...new Set([
      ses + "configuration-set/" + r.configurationSet,
      ...[domain, ...domains, ...addresses].map(
        (name) => ses + "identity/" + name,
      ),
    ]),
  ];
  const tracking = disableTrackingGrant(r.region);
  requireCheck(
    Array.isArray(rules) &&
      rules.length === 2 &&
      rules.some((rule) => isDeepStrictEqual(rule, tracking)),
    "açılma ve tıklama takibini kapatma yetkisi",
  );
  const grant = rules.find((rule) => rule?.Action === "ses:SendEmail");
  const condition = {
    StringEquals: { "ses:FromAddress": sender },
    "ForAllValues:StringLike": { "ses:Recipients": recipients },
    Null: { "ses:Recipients": "false" },
    Bool: { "aws:SecureTransport": "true" },
  };
  // IAM resource and recipient order is irrelevant. Preserve exact string equality.
  const sameEntries = (actual, expected) =>
    Array.isArray(actual) &&
    actual.length === expected.length &&
    new Set(actual).size === expected.length &&
    expected.every((item) => actual.includes(item));
  const allowed =
    grant?.Condition?.["ForAllValues:StringLike"]?.["ses:Recipients"];
  requireCheck(
    grant?.Effect === "Allow" &&
      sameEntries(allowed, recipients) &&
      isDeepStrictEqual(grant.Condition, {
        ...condition,
        "ForAllValues:StringLike": { "ses:Recipients": allowed },
      }) &&
      sameEntries(grant.Resource, resources),
    "gönderici yetkisi veya izinli alıcı",
  );
  return {
    verified,
    canonical,
    worker: [
      {
        Effect: "Allow",
        Action: "ses:SendEmail",
        Resource: resources,
        Condition: condition,
      },
      tracking,
    ],
    intake: [
      {
        Effect: "Allow",
        Action: ["sqs:ReceiveMessage", "sqs:DeleteMessage"],
        Resource: sqs,
      },
    ],
  };
}
export async function sessions(app, bindings, call = aws, folder = state) {
  const grants = await checkAWS(app, bindings, call);
  async function role(name, statements) {
    const roleArn = "arn:aws:iam::" + app.route.account + ":role/" + name;
    // Pass the policy in a restricted temporary file rather than exposing mailboxes in argv.
    const { Credentials: c } = await assume(roleArn, statements, call, folder);
    requireCheck(
      c?.AccessKeyId?.startsWith("ASIA") &&
        c.SessionToken &&
        c.SecretAccessKey &&
        Date.parse(c.Expiration) > Date.now() + 120000,
      "kısa süreli rol",
    );
    return {
      expires: Date.parse(c.Expiration),
      env: {
        AWS_ACCESS_KEY_ID: c.AccessKeyId,
        AWS_SECRET_ACCESS_KEY: c.SecretAccessKey,
        AWS_SESSION_TOKEN: c.SessionToken,
        AWS_EC2_METADATA_DISABLED: "true",
      },
    };
  }
  const [worker, intake] = await Promise.all([
    role(bindings.senderRole, grants.worker),
    role(bindings.intakeRole, grants.intake),
  ]);
  return {
    verified: grants.verified,
    canonical: grants.canonical,
    worker: worker.env,
    intake: intake.env,
    until: Math.min(worker.expires, intake.expires) - 60000,
  };
}
async function assume(arn, statements, call, folder) {
  const dir = sessionFolder(folder, "hc-policy-");
  try {
    const file = join(dir, "policy.json");
    const policy = JSON.stringify({
      Version: "2012-10-17",
      Statement: statements,
    });
    requireCheck(
      policy.length <= 2048,
      "Geçici AWS oturum politikası çok büyük. HC_SANDBOX_ADDRESSES ile daha az adres seçerek boyutu azaltabilirsiniz.",
    );
    writeFileSync(file, policy, { mode: 0o600, flag: "wx" });
    return await call(
      "sts",
      "assume-role",
      "--role-arn",
      arn,
      "--role-session-name",
      "HodeConnectConsole",
      "--duration-seconds",
      "3600",
      "--policy",
      "file://" + file,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
