import { visit } from "jsonc-parser";
import { Problem } from "../messages/model.js";
export function decode(raw: Uint8Array, maxDepth = 12): unknown {
  try {
    const json = new TextDecoder("utf-8", { fatal: true }).decode(raw);
    const keys: Set<string>[] = [];
    let depth = 0;
    const enter = () => {
      if (++depth > maxDepth) throw new Error("JSON depth limit");
    };
    const leave = () => {
      depth--;
    };
    const check = (s: string) => {
      if (!s.isWellFormed()) throw new Error("Invalid Unicode");
    };
    visit(
      json,
      {
        onObjectBegin: () => {
          enter();
          keys.push(new Set());
        },
        onObjectEnd: () => {
          leave();
          keys.pop();
        },
        onArrayBegin: enter,
        onArrayEnd: leave,
        onObjectProperty: (key) => {
          check(key);
          const current = keys.at(-1);
          if (!current || current.has(key))
            throw new Error("Duplicate or misplaced key");
          current.add(key);
        },
        onLiteralValue: (value: unknown) => {
          if (typeof value === "string") check(value);
        },
        onError: () => {
          throw new Error("Malformed JSON");
        },
      },
      { disallowComments: true, allowTrailingComma: false },
    );
    return JSON.parse(json);
  } catch {
    throw new Problem(400, "bad_request");
  }
}
