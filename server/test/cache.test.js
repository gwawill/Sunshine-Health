import { test } from "node:test";
import assert from "node:assert/strict";
import { makeCache } from "../lib/cache.js";

const clockAt = () => {
  let now = 1000;
  return { clock: () => now, add: (ms) => (now += ms) };
};

test("a value is loaded once, then served from the cache", async () => {
  const c = makeCache({ ttlMs: 60000 });
  let loads = 0;
  const load = async () => ++loads;
  assert.equal(await c.remember("k", load), 1);
  assert.equal(await c.remember("k", load), 1);
  assert.equal(loads, 1);
});

test("after 60 seconds it is loaded again", async () => {
  const t = clockAt();
  const c = makeCache({ ttlMs: 60000, clock: t.clock });
  let loads = 0;
  await c.remember("k", async () => ++loads);
  t.add(59999);
  await c.remember("k", async () => ++loads);
  assert.equal(loads, 1);
  t.add(1);
  assert.equal(await c.remember("k", async () => ++loads), 2);
});

test("clear by prefix drops only those keys", async () => {
  const c = makeCache();
  c.set("doctors:approved", [1]);
  c.set("doctors:id:a", { id: "a" });
  c.set("other", 1);
  c.clear("doctors:");
  assert.equal(c.get("doctors:approved"), undefined);
  assert.equal(c.get("doctors:id:a"), undefined);
  assert.equal(c.get("other"), 1);
});

test("not found (null) is not kept, so a new doctor shows at once", async () => {
  const c = makeCache();
  let loads = 0;
  await c.remember("k", async () => { loads++; return null; });
  await c.remember("k", async () => { loads++; return null; });
  assert.equal(loads, 2);
});

test("many requests at once share one load", async () => {
  const c = makeCache();
  let loads = 0;
  const load = () => new Promise((r) => setTimeout(() => r(++loads), 10));
  const all = await Promise.all([c.remember("k", load), c.remember("k", load), c.remember("k", load)]);
  assert.deepEqual(all, [1, 1, 1]);
  assert.equal(loads, 1);
});

test("a failed load is not kept, and the error reaches the caller", async () => {
  const c = makeCache();
  await assert.rejects(c.remember("k", async () => { throw new Error("db down"); }), /db down/);
  assert.equal(await c.remember("k", async () => "ok"), "ok");
});

test("the cache stays small: the oldest entry goes when full", () => {
  const c = makeCache({ maxEntries: 2 });
  c.set("a", 1);
  c.set("b", 2);
  c.set("c", 3);
  assert.equal(c.get("a"), undefined);
  assert.equal(c.size(), 2);
});
