// Synthetic regression suite for the former staff console only.
import { Work, type Command } from "../../src/staff/work.js";
import { digest, scope } from "../../src/access/registry.js";
import { Denied } from "../../src/staff/common.js";
const trials: Record<string, unknown> = {
  alerts: { monitor: "Sample API", state: "degraded", incidentId: "inc_01ABC" },
  accounts: { code: "000000", validMinutes: 5 },
  billing: {
    plan: "Standard",
    renewalDate: "2027-02-05",
    accountPage: "billing",
  },
};

export class OriginalStaffWork extends Work {
  override get editing() {
    return (
      !!this.token &&
      this.app.enabled &&
      this.app.credentials.some(
        (k) =>
          !k.apiVersion &&
          k.sha256 === digest(this.token) &&
          k.scopes.length === 1 &&
          k.scopes[0] === "templates.manage" &&
          Date.parse(k.expiresAt) > Date.now(),
      ) &&
      this.app.environment === "development" &&
      this.app.route.type === "sink"
    );
  }
  protected override async library(cmd: Command) {
    const get = async (
      path: string,
      body?: object,
      method = "GET",
      expected?: number,
    ) => {
      const response = await this.call("/v1/template-library" + path, {
        method,
        redirect: "error",
        signal: AbortSignal.timeout(5000),
        headers: {
          authorization: "Bearer " + this.token,
          "x-hodeconnect-expected-scope": scope(this.app),
          ...(expected ? { "if-match": '"' + expected + '"' } : {}),
          ...(body ? { "content-type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Denied(
          response.status === 401 ? 403 : response.status,
          typeof result.field === "string" ? result.field : undefined,
        );
      return result;
    };
    const path = "id" in cmd ? "/" + cmd.id : "";
    switch (cmd.action) {
      case "list": {
        const { items } = await get("");
        const catalog = this.app.catalog!;
        const products = new Map(catalog.products.map((p) => [p.revision, p]));
        return {
          items: items.map((item: { base: string }) => {
            const product = products.get(item.base);
            const brands = catalog.grants
              .filter((g) => g.state === "active" && g.template === item.base)
              .map((g) => {
                const brand = catalog.brands.find(
                  (b) => b.revision === g.brand,
                )!;
                return {
                  name: brand.name,
                  mark: brand.mark,
                  logo: brand.logo,
                  locales: g.locales,
                };
              });
            return {
              ...item,
              owner: scope(this.app),
              key: product?.key,
              sender: product?.sender,
              brands,
            };
          }),
        };
      }
      case "head":
        return get(path);
      case "version": {
        const version = await get(path + "/versions/" + cmd.version);
        return { ...version, sample: trials[version.definition.sender] };
      }
      case "history": {
        const result = await get(
          path + "/history" + (cmd.before ? "?before=" + cmd.before : ""),
        );
        for (const item of result.items) delete item.actor;
        return result;
      }
      case "preview": {
        const saved = await get(path + "/versions/" + cmd.version);
        return get(
          path + "/preview",
          {
            version: cmd.version,
            locale: cmd.locale,
            variables: trials[saved.definition.sender],
            copy: cmd.copy,
          },
          "POST",
        );
      }
      case "create":
        return get("", { id: cmd.id, base: cmd.base, copy: cmd.copy }, "POST");
      case "save":
        return get(
          path + "/versions",
          { copy: cmd.copy },
          "POST",
          cmd.revision,
        );
      case "publish":
        return get(
          path + "/publish",
          { version: cmd.version },
          "POST",
          cmd.revision,
        );
      case "disable":
        return get(path + "/disable", undefined, "POST", cmd.revision);
      case "delete":
        return get(path, undefined, "DELETE", cmd.revision);
      default:
        throw new Denied();
    }
  }
}
