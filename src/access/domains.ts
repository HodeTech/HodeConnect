import { digest, scope, type App } from "./registry.js";

export function groups(app: App, from: string) {
  const r = app.route;
  const org = app.organization + "/" + app.environment;
  return {
    organization: org,
    provider:
      r.type === "sink" ? "sink/" + org : "ses/" + r.account + "/" + r.region,
    project: org + "/" + app.project,
    sender: org + "/" + digest(from.toLowerCase()),
    application: scope(app),
  };
}
export function trustDomains(app: App) {
  const { organization, provider } = groups(app, "");
  return ["org/" + organization, "provider/" + provider];
}
