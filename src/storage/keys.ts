import type { Vault } from "../access/vault.js";
import type { Tx } from "./transaction.js";

export async function authorizeKeys(t: Tx, vault: Vault, publish: boolean) {
  const active = t.catalog.payload_version;
  if (vault.version < active || (!publish && vault.version !== active))
    throw new Error("Stale payload key");
  if (vault.version === 0 && t.epoch !== undefined)
    throw new Error("Missing private payload key");
  if (publish && vault.version)
    await t.db.query(
      "insert into hm_key(scope,version,verifier) values($1,$2,$3) on conflict do nothing",
      [t.s, vault.version, vault.verifier(t.s, vault.version)],
    );
  const { rows } = await t.db.query<{
    version: number;
    verifier: string | null;
  }>(
    `select v.version,k.verifier from (
   select $2::int version union select distinct payload_version from hm_message where scope=$1
   and state in ('queued','scheduled','dispatching','retry_wait') union select version from hm_asset where scope=$1 and expires>clock_timestamp()) v
   left join hm_key k on k.scope=$1 and k.version=v.version`,
    [t.s, vault.version],
  );
  for (const { version, verifier } of rows) {
    if (version === 0) {
      // The legacy reader uses the same root already verified by key_check.
      vault.verifier(t.s, 0);
      continue;
    }
    if (vault.verifier(t.s, version) !== verifier)
      throw new Error("Payload key mismatch");
  }
  if (vault.version > active)
    await t.db.query("update hm_stream set payload_version=$2 where scope=$1", [
      t.s,
      vault.version,
    ]);
}

export async function rotate(t: Tx, vault: Vault) {
  if (vault.version !== t.catalog.payload_version)
    throw new Error("Stale payload key");
  const { rows } = await t.db.query<{
    id: string;
    payload: Buffer;
    payload_version: number;
  }>(
    `
 select id,payload,payload_version from hm_message where scope=$1 and payload_version<$2 and payload is not null
  and deadline>$3 and state in ('queued','scheduled','retry_wait') order by payload_version,id limit 50 for update`,
    [t.s, vault.version, t.now],
  );
  let changed = 0,
    corrupt = 0;
  for (const row of rows) {
    if (
      t.epoch !== undefined &&
      !(
        await t.db.query(
          "select 1 from hm_message where scope=$1 and id=$2 and deadline>clock_timestamp()",
          [t.s, row.id],
        )
      ).rowCount
    )
      continue;
    let data;
    try {
      data = vault.open(t.s, row.id, row.payload, row.payload_version);
    } catch {
      corrupt++;
      continue;
    }
    await t.db.query(
      "update hm_message set payload=$3,payload_version=$4 where scope=$1 and id=$2",
      [t.s, row.id, vault.seal(t.s, row.id, data), vault.version],
    );
    changed++;
  }
  return { changed, corrupt };
}
