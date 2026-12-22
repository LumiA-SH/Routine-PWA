import { request, heads, records } from "./drive.js";
import { pack, unpack } from "./storage.js";
export async function pull(id) {
  if (!/^[\w-]+$/.test(id)) throw Error("파일 ID 오류");
  return unpack(
    new Uint8Array(
      await (
        await request("drive/v3/files/" + id + "?alt=media")
      ).arrayBuffer(),
    ),
  );
}
export async function push(v, parents) {
  const operation = v.operation || crypto.randomUUID(),
    boundary = "routine_" + crypto.randomUUID();
  const metadata = {
    name: "Routine-" + new Date().toISOString().replace(/[:.]/g, "-") + ".zip",
    description: JSON.stringify({ parents }),
    appProperties: { routineMobileSync: "1", operation },
  };
  const bytes = pack(v);
  if (bytes.length > 160 * 1024 * 1024)
    throw Error("모바일 백업 한도 160MB를 넘었어요.");
  const body = new Blob([
    "--" +
      boundary +
      "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n",
    JSON.stringify(metadata),
    "\r\n--" + boundary + "\r\nContent-Type: application/zip\r\n\r\n",
    bytes,
    "\r\n--" + boundary + "--",
  ]);
  return (
    await request("upload/drive/v3/files?uploadType=multipart&fields=id", {
      method: "POST",
      headers: { "Content-Type": "multipart/related; boundary=" + boundary },
      body,
    })
  ).json();
}
export function decide(local, rows) {
  const tips = heads(rows),
    ids = tips.map((x) => x.id);
  if (ids.length > 1) return { type: "conflict", ids };
  if (!ids.length && local.parents.length)
    throw Error(
      "Drive의 이전 백업을 찾을 수 없습니다. 기기 자료를 유지했습니다.",
    );
  if (local.operation && tips[0]?.operation === local.operation)
    return { type: "ack", ids };
  if (local.dirty)
    return {
      type:
        ids.length === local.parents.length &&
        ids.every((id) => local.parents.includes(id))
          ? "push"
          : "conflict",
      ids,
    };
  return {
    type: ids.length && !local.parents.includes(ids[0]) ? "pull" : "idle",
    ids,
  };
}
export async function sync(v, choice) {
  const rows = await records(),
    { type, ids } = decide(v, rows);
  let next = {
    ...v,
    synced: Date.now(),
    dirty: false,
    parents: ids,
    operation: null,
  };
  if (type === "conflict" && !choice) return { conflict: ids };
  if (
    choice &&
    JSON.stringify([...ids].sort()) !== JSON.stringify([...choice.ids].sort())
  )
    throw Error("백업이 바뀌었습니다. 다시 확인하세요.");
  if (type === "pull" || choice?.id) {
    if (choice?.id && !ids.includes(choice.id)) throw Error("잘못된 선택");
    Object.assign(next, await pull(choice?.id || ids[0]));
  }
  if (type === "push" || choice) {
    const row = await push(
      { ...next, operation: choice ? crypto.randomUUID() : v.operation },
      ids,
    );
    next.parents = [row.id];
  }
  return { next, recovery: type === "pull" || !!choice };
}
