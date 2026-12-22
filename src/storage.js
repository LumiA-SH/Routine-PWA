import { zipSync, unzipSync, strToU8, strFromU8 } from "fflate";
import { fresh, validate, refund } from "./core.js";
const asset =
  /^(assets\/[0-9a-f]{64}\.(png|jpg|jpeg|webp)|documents\/[0-9a-f]{64}\.(txt|md|csv|json|pdf|docx))$/i;
export const blank = () => ({
  s: fresh(),
  files: {},
  rev: 0,
  dirty: false,
  parents: [],
});
export async function hash(bytes) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
}
export function pack({ s, files }) {
  validate(s);
  const state = JSON.stringify(s),
    z = { "state.json": strToU8(state) };
  for (const [k, b] of Object.entries(files))
    if (asset.test(k) && state.includes(k.split("/")[1]))
      z[k] = [b, { level: 0 }];
  return zipSync(z, { level: 3 });
}
export async function unpack(bytes) {
  if (bytes.length > 160 * 1024 * 1024)
    throw Error("모바일 ZIP 한도는 160MB입니다.");
  let n = 0,
    count = 0;
  const z = unzipSync(bytes, {
    filter: (f) => {
      if (f.name === "assets/" || f.name === "documents/") return false;
      if (
        ++count > 3000 ||
        !(asset.test(f.name) || f.name === "state.json") ||
        f.originalSize > 64000000 ||
        (n += f.originalSize) > 220 * 1024 ** 2
      )
        throw Error("백업 파일 구성 또는 크기를 확인하세요.");
      return true;
    },
  });
  if (!z["state.json"]) throw Error("Routine 자료 백업 ZIP을 선택하세요.");
  const s = JSON.parse(strFromU8(z["state.json"]), (k, v) => {
    if (["__proto__", "constructor", "prototype"].includes(k))
      throw Error("지원하지 않는 필드입니다.");
    return v;
  });
  validate(s);
  for (const c of s.characters)
    if (
      !Array.isArray(c.expressions) ||
      !c.expressions.every((x) => typeof x.image === "string")
    )
      throw Error("캐릭터 표정 오류");
  if (s.selected && !s.characters.some((c) => c.id === s.selected))
    throw Error("캐릭터 선택 오류");
  for (const p of s.purchases)
    if (p.status === "pending") refund(s, p.id, "백업 복원");
  delete z["state.json"];
  for (const [k, b] of Object.entries(z))
    if ((await hash(b)) !== k.split("/")[1].slice(0, 64))
      throw Error("첨부 파일 무결성 오류");
  return { s, files: z };
}
export function download(bytes, name) {
  const url = URL.createObjectURL(
      new Blob([bytes], {
        type: name.endsWith(".zip") ? "application/zip" : "text/markdown",
      }),
    ),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
let db;
export async function openDB() {
  db = await new Promise((ok, no) => {
    const q = indexedDB.open(
      "routine-mobile:" + new URL("./", location.href).pathname,
      1,
    );
    q.onupgradeneeded = () => q.result.createObjectStore("local");
    q.onsuccess = () => ok(q.result);
    q.onerror = () => no(q.error);
  });
  return (await read()) || blank();
}
export function read(key = "live") {
  return new Promise((ok, no) => {
    const q = db.transaction("local").objectStore("local").get(key);
    q.onsuccess = () => ok(q.result);
    q.onerror = () => no(q.error);
  });
}
export function commit(prev, next, recovery = false) {
  const v = { ...next, rev: prev.rev + 1 };
  return new Promise((ok, no) => {
    const t = db.transaction("local", "readwrite"),
      o = t.objectStore("local"),
      check = o.get("live");
    check.onsuccess = () => {
      if ((check.result?.rev || 0) !== prev.rev) {
        t.abort();
        return;
      }
      if (recovery) o.put(prev, "previous");
      o.put(v, "live");
    };
    t.oncomplete = () => ok(v);
    t.onabort = () =>
      no(
        Error(
          t.error
            ? "저장 공간을 확인하세요."
            : "다른 창에서 자료가 바뀌었습니다. 새로고침하세요.",
        ),
      );
  });
}
export async function mirror(v) {
  if (!navigator.storage?.getDirectory) return false;
  const root = await navigator.storage.getDirectory(),
    file = await root.getFileHandle("routine-mobile-current.zip", {
      create: true,
    });
  if (!file.createWritable) return false;
  const data = pack(v),
    stream = await file.createWritable();
  await stream.write(data);
  await stream.close();
  return true;
}
