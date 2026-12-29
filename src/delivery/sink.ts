import type {
  DispatchResult,
  EvidenceResult,
  ProviderPort,
} from "../../contracts/provider.js";
import { opaque } from "../access/vault.js";
import { oneClick } from "./unsubscribe.js";
import type { RenderedMail } from "../../contracts/provider.js";
import { features } from "./features.js";
export class Sink implements ProviderPort {
  constructor(private readonly prefix: "fake" | "other" = "fake") {}
  readonly features: ProviderPort["features"] = {
    ...features,
    purposes: [...features.purposes, "marketing"],
    supportsOneClickUnsubscribe: true,
  };
  async sendOnce(mail?: RenderedMail): Promise<DispatchResult> {
    if (
      mail?.purpose === "marketing" &&
      (mail.visible ||
        !mail.version2 ||
        mail.version2.extraTo.length ||
        !oneClick.shape.url.safeParse(mail.version2.unsubscribe).success)
    )
      return { outcome: "not_accepted", reason: "policy" };
    return { outcome: "accepted", receiptId: opaque(this.prefix) };
  }
  async verifyAndNormalize(): Promise<EvidenceResult> {
    return { outcome: "invalid" };
  }
  async reconcile() {
    return { outcome: "unsupported" } as const;
  }
}
