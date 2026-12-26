import test from "node:test";
import assert from "node:assert/strict";
import { blank, pack, unpack } from "../src/storage.js";
import { decide } from "../src/cloud.js";
const a = { id: "a", parents: [], operation: "op" };
test("zip", async () => {
  let v = blank();
  assert.deepEqual((await unpack(pack(v))).s, v.s);
  await assert.rejects(unpack(new Uint8Array(5)));
});
test("drive", () => {
  let v = blank();
  assert.equal(decide(v, [a]).type, "pull");
  v.dirty = true;
  assert.equal(decide(v, []).type, "push");
  assert.equal(decide(v, [a]).type, "conflict");
  v.operation = "op";
  assert.equal(decide(v, [a]).type, "ack");
  assert.throws(() => decide(v, [{ ...a, parents: ["missing"] }]));
});
test("long character profile survives backup and restore", async () => {
  const v = blank();
  const profile = "대화 시험".repeat(20000) + "끝";
  v.s.characters.push({id:"11111111-1111-4111-8111-111111111111",name:"시험",profile,expressions:[]});
  assert.equal((await unpack(pack(v))).s.characters[0].profile, profile);
});
