import type {
  DispatchResult,
  EvidenceResult,
  ProviderPort,
} from "../../contracts/provider.js";
import { opaque } from "../access/vault.js";
import { features } from "./features.js";
export class Sink implements ProviderPort {
  constructor(private readonly prefix: "fake" | "other" = "fake") {}
  readonly features: ProviderPort["features"] = {
    ...features,
    purposes: [...features.purposes, "marketing"],
    supportsOneClickUnsubscribe: true,
  };
  async sendOnce(): Promise<DispatchResult> {
    return { outcome: "accepted", receiptId: opaque(this.prefix) };
  }
  async verifyAndNormalize(): Promise<EvidenceResult> {
    return { outcome: "invalid" };
  }
  async reconcile() {
    return { outcome: "unsupported" } as const;
  }
}
