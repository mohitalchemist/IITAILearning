import { test } from "node:test";
import assert from "node:assert/strict";
import { flushFeedback, loadFaqCache, pendingFeedback, queueFeedback, saveFaqCache, withTimeout } from "./resilience.js";

// Minimal in-memory stand-in for localStorage.
function fakeStorage() {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) };
}

test("withTimeout resolves fast promises and rejects slow ones with TIMEOUT", async () => {
  assert.equal(await withTimeout(Promise.resolve("ok"), 50), "ok");
  await assert.rejects(withTimeout(new Promise(() => {}), 20), (e) => e.code === "TIMEOUT");
});

test("FAQ cache round-trips and ignores empty data", () => {
  const s = fakeStorage();
  assert.equal(loadFaqCache(s), null);
  saveFaqCache([{ id: 1, question: "Q", answer: "A" }], s);
  assert.equal(loadFaqCache(s).faqs[0].question, "Q");
  saveFaqCache([], s);
  assert.equal(loadFaqCache(s), null);
});

test("queued feedback is kept on failure and removed once sent", async () => {
  const s = fakeStorage();
  queueFeedback({ id: "a" }, s);
  queueFeedback({ id: "b" }, s);
  assert.equal(pendingFeedback(s).length, 2);

  const failing = async () => ({ error: { message: "down" } });
  assert.deepEqual(await flushFeedback(failing, s), { sent: 0, left: 2 });

  const flaky = async (row) => (row.id === "a" ? { error: null } : { error: { message: "down" } });
  assert.deepEqual(await flushFeedback(flaky, s), { sent: 1, left: 1 });
  assert.deepEqual(pendingFeedback(s), [{ id: "b" }]);

  const duplicate = async () => ({ error: { code: "23505" } }); // already saved earlier
  assert.deepEqual(await flushFeedback(duplicate, s), { sent: 1, left: 0 });
});

test("a throwing insert counts as a failure, not a crash", async () => {
  const s = fakeStorage();
  queueFeedback({ id: "x" }, s);
  const throws = async () => {
    throw new Error("network");
  };
  assert.deepEqual(await flushFeedback(throws, s), { sent: 0, left: 1 });
});

test("queue is capped so storage cannot grow forever", () => {
  const s = fakeStorage();
  for (let i = 0; i < 60; i++) queueFeedback({ id: String(i) }, s);
  assert.equal(pendingFeedback(s).length, 50);
  assert.equal(pendingFeedback(s)[0].id, "10");
});
