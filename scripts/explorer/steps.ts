// Pure, bounded data transformations shared by the browser and the test suite.
type Scalar = string | number | boolean | null;
type Fields = Record<string, string>;
type Variables = Map<string, Scalar>;
type Check = { path: string; expected: Scalar; exists: boolean };
export function editorJSON(value: unknown) {
  return JSON.stringify(value, null, 2);
}
type Snapshot = {
  now: number;
  uuid: string;
  script: string | null;
  vars: Variables;
};
export function intentCache() {
  const recent = new Map<string, Snapshot>();
  return {
    canRefresh(key: string, body: string, original: string) {
      return body === original && !recent.has(key);
    },
    prepare(key: string | null, script: string, variables: Variables) {
      const old = key ? recent.get(key) : undefined;
      const snapshot: Snapshot = {
        now: old?.now ?? Date.now(),
        uuid: old?.uuid ?? crypto.randomUUID(),
        script,
        vars: old?.script === script ? old.vars : new Map(variables),
      };
      function commit() {
        if (!key) return;
        recent.delete(key);
        recent.set(key, snapshot);
        if (recent.size > 32) recent.delete(recent.keys().next().value!);
      }
      return { snapshot, commit };
    },
    clearVariables() {
      for (const snapshot of recent.values()) {
        snapshot.script = null;
        snapshot.vars.clear();
      }
    },
  };
}
export const formats = [
  "application/json",
  "application/json; charset=utf-8",
  "text/plain",
];
export const accepts = ["application/json", "*/*"];
const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const scalar = (v: unknown): v is Scalar =>
  v === null ||
  typeof v === "string" ||
  typeof v === "boolean" ||
  Number.isFinite(v);
const variable = /^[A-Za-z][A-Za-z0-9_]{0,31}$/;
function entries(value: unknown) {
  if (!record(value) || Object.keys(value).length > 16)
    throw new Error("En çok 16 alanlı bir JSON nesnesi kullan.");
  return Object.entries(value);
}
function read(text: string, label: string) {
  if (text.length > 4096)
    throw new Error(label + " en çok 4096 karakter olabilir.");
  try {
    return entries(JSON.parse(text.trim() || "{}"));
  } catch {
    throw new Error(
      label + " için geçerli bir JSON nesnesi gir (en fazla 16 alan).",
    );
  }
}
function parts(path: string) {
  const keys = path.split(".");
  if (
    keys.length > 8 ||
    !keys.every(
      (k) =>
        /^[A-Za-z0-9_-]{1,64}$/.test(k) &&
        !["__proto__", "prototype", "constructor"].includes(k),
    )
  )
    throw new Error("Geçersiz alan yolu. Örnek biçim body.template.locale");
  return keys;
}
function resolve(
  value: unknown,
  vars: Variables,
  dynamic?: { now: number; uuid: string },
): Scalar {
  if (!scalar(value))
    throw new Error("Alan değeri metin, sayı, boolean veya null olmalı.");
  if (typeof value !== "string" || !value.includes("{{")) return value;
  const name = /^\{\{([^{}]+)\}\}$/.exec(value)?.[1];
  if (!name)
    throw new Error("Değişkeni tek başına kullan. Örneğin {{messageId}}");
  if (dynamic && name === "uuid") return dynamic.uuid;
  if (dynamic && /^now\+\d{1,6}$/.test(name))
    return (
      new Date(dynamic.now + Number(name.slice(4)) * 1000)
        .toISOString()
        .slice(0, 19) + "Z"
    );
  if (!vars.has(name))
    throw new Error(
      "Değişken bulunamadı. Önce ilgili isteği çalıştır veya değişken adını kontrol et.",
    );
  return vars.get(name)!;
}

function readBody(source: string): unknown {
  try {
    return JSON.parse(source);
  } catch {
    throw new Error("Gövde geçerli bir JSON olmalı.");
  }
}

function setBodyField(
  body: unknown,
  keys: string[],
  path: string,
  value: Scalar,
) {
  let target: unknown = body;
  const leaf = keys.pop()!;
  for (const key of keys) {
    if (
      Array.isArray(target) &&
      /^(0|[1-9][0-9]*)$/.test(key) &&
      Object.hasOwn(target, key)
    ) {
      target = target[Number(key)];
      continue;
    }
    if (!record(target) || !Object.hasOwn(target, key))
      throw new Error("Gövde yolu bulunamadı · " + path);
    target = target[key];
  }
  if (
    !record(target) ||
    (!Object.hasOwn(target, leaf) &&
      !(keys.length === 0 && leaf === "reference"))
  )
    throw new Error("Gövde alanı bulunamadı · " + path);
  target[leaf] = value;
}

function setField(fields: Fields, result: Fields, path: string, value: Scalar) {
  if (
    !Object.hasOwn(fields, path) ||
    (typeof value !== "string" && typeof value !== "number")
  )
    throw new Error("Bu işlemde düzenlenemeyen alan · " + path);
  const val = String(value);
  if (
    (path === "headers.Accept" && !accepts.includes(val)) ||
    (path === "headers.Content-Type" && !formats.includes(val))
  )
    throw new Error("Başlıklar sekmesindeki değerlerden birini seç.");
  result[path] = val;
}

export function prepare(
  text: string,
  fields: Fields,
  source: string | undefined,
  vars: Variables,
  dynamic: { now: number; uuid: string },
  pin?: "params.messageId" | "params.after",
) {
  const patch = read(text, "İstek öncesi");
  const result = { ...fields };
  let body: unknown;
  for (const [path, input] of patch) {
    if (path === pin) continue;
    const [root, ...keys] = parts(path);
    const value = resolve(input, vars, dynamic);
    if (root === "body" && keys.length && source !== undefined) {
      if (body === undefined) body = readBody(source);
      setBodyField(body, keys, path, value);
    } else setField(fields, result, path, value);
  }
  return {
    fields: result,
    body: body === undefined ? source : JSON.stringify(body, null, 2),
  };
}

function responsePath(path: string) {
  const [root, ...keys] = parts(path);
  if (
    path !== "status" &&
    !(root === "body" && keys.length) &&
    !(root === "headers" && keys.length === 1)
  )
    throw new Error("Yanıt için status, body.alan veya headers.başlık kullan.");
  return path;
}

function expectation(path: string, value: unknown, vars: Variables): Check {
  const exists =
    record(value) && value.exists === true && Object.keys(value).length === 1;
  return {
    path: responsePath(path),
    exists,
    expected: exists ? null : resolve(value, vars),
  };
}

// Compile before dispatch. A malformed post-request step must never trigger a write.
export function plan(text: string, vars: Variables) {
  const checks: Check[] = [];
  const saves = new Map<string, string>();
  for (const [action, params] of read(text, "Yanıt sonrası")) {
    if (action === "expect") {
      for (const [path, value] of entries(params))
        checks.push(expectation(path, value, vars));
    } else if (action === "save") {
      for (const [name, path] of entries(params)) {
        if (!variable.test(name) || name === "uuid" || typeof path !== "string")
          throw new Error("save içinde değişken adı ve yanıt yolu kullan.");
        saves.set(name, responsePath(path));
      }
    } else
      throw new Error(
        "Yanıt sonrasında yalnızca expect ve save kullanılabilir.",
      );
  }
  return { checks, saves };
}

export function evaluate(
  program: ReturnType<typeof plan>,
  response: { status: number; body: unknown; headers: Fields },
  vars: Variables,
) {
  function get(path: string) {
    let current: unknown = response;
    for (const [i, key] of path.split(".").entries()) {
      const name =
        i === 1 && path.startsWith("headers.") ? key.toLowerCase() : key;
      if (!record(current) && !Array.isArray(current)) return;
      if (!Object.hasOwn(current, name)) return;
      current = (current as Record<string, unknown>)[name];
    }
    return current;
  }
  const results = program.checks.map(({ path, exists, expected }) => {
    const value = get(path);
    const pass = exists ? value !== undefined : expected === value;
    const display =
      value === undefined ? "alan yok" : JSON.stringify(value).slice(0, 120);
    return {
      pass,
      description:
        path +
        " · " +
        (exists ? "alan mevcut" : JSON.stringify(expected)) +
        (pass ? "" : " · Gelen değer " + display),
    };
  });
  const staged: Variables = new Map();
  for (const [name, path] of program.saves) {
    const value = get(path);
    if (scalar(value)) staged.set(name, value);
    else
      results.push({
        pass: false,
        description: name + " · " + path + " tek bir değer içermeli.",
      });
  }
  if (results.every((r) => r.pass)) {
    for (const [name, value] of staged) {
      vars.set(name, value);
      results.push({
        pass: true,
        description: name + " değişkeni kaydedildi.",
      });
    }
  } else if (staged.size)
    results.push({
      pass: false,
      description: "Kontroller başarısız. Değişkenler güncellenmedi.",
    });
  return results;
}
