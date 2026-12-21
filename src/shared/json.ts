import { visit } from "jsonc-parser";
import { Problem } from "../messages/model.js";
export function decode(raw: Uint8Array): unknown {
  try {
    const json = new TextDecoder("utf-8", { fatal: true }).decode(raw);
    const keys: Set<string>[] = [];
    let depth = 0;
    const enter = () => {
      if (++depth > 12) throw Error();
    };
    const leave = () => {
      depth--;
    };
    const check = (s: string) => {
      if (!s.isWellFormed()) throw Error();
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
          if (!current || current.has(key)) throw Error();
          current.add(key);
        },
        onLiteralValue: (value: unknown) => {
          if (typeof value === "string") check(value);
        },
        onError: () => {
          throw Error();
        },
      },
      { disallowComments: true, allowTrailingComma: false },
    );
    return JSON.parse(json);
  } catch {
    throw new Problem(400, "bad_request");
  }
}
