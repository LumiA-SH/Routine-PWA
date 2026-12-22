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
