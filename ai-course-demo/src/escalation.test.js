import { test } from "node:test";
import assert from "node:assert/strict";
import { deepAnswer, detectIntent, escalate, expandSynonyms, isOutOfScope, quickAnswer, trailText } from "./escalation.js";
import { faqs } from "./demoData.js";

const never = () => new Promise(() => {});

test("tier 1 answers exact questions, tier 2 handles everyday wording", () => {
  assert.equal(quickAnswer("Where is my order?", faqs).faqId, 1);
  assert.equal(quickAnswer("I want my money back", faqs), null);
  assert.equal(deepAnswer("I want my money back", faqs).faqId, 3);
  assert.equal(deepAnswer("my parcel hasn't arrived", faqs).faqId, 1);
  assert.equal(deepAnswer("can I send it back?", faqs).faqId, 2);
  assert.match(deepAnswer("hello there", faqs).text, /Hello/);
  assert.equal(deepAnswer("what's the weather today", faqs), null);
});

test("synonym expansion", () => {
  assert.equal(expandSynonyms("Track my parcel"), "order my order");
});

test("tier 1 success stops the chain", async () => {
  const r = await escalate("q", [
    { key: "quick", label: "Q", timeoutMs: 50, run: () => ({ text: "A" }) },
    { key: "deep", label: "D", timeoutMs: 50, run: () => assert.fail("should not run") },
  ]);
  assert.equal(r.tier.key, "quick");
  assert.equal(trailText(r.trail), "Q: answered");
});

test("timeout on tier 1 escalates to tier 2", async () => {
  const steps = [];
  const r = await escalate(
    "q",
    [
      { key: "quick", label: "Q", timeoutMs: 20, run: never },
      { key: "deep", label: "D", timeoutMs: 50, run: () => ({ text: "A" }) },
    ],
    (t) => steps.push(t.key)
  );
  assert.deepEqual(steps, ["quick", "deep"]);
  assert.equal(r.tier.key, "deep");
  assert.equal(trailText(r.trail), "Q: timed out → D: answered");
});

test("all tiers failing returns no answer (app hands off to a human)", async () => {
  const r = await escalate("q", [
    { key: "quick", label: "Q", timeoutMs: 20, run: never },
    { key: "deep", label: "D", timeoutMs: 50, run: () => { throw new Error("down"); } },
  ]);
  assert.equal(r.answer, null);
  assert.equal(trailText(r.trail), "Q: timed out → D: failed");
});

test("no answer (not an error) also escalates", async () => {
  const r = await escalate("q", [
    { key: "quick", label: "Q", timeoutMs: 20, run: () => null },
    { key: "deep", label: "D", timeoutMs: 20, run: () => null },
  ]);
  assert.equal(trailText(r.trail), "Q: no answer → D: no answer");
});

test("small talk is answered by the deep tier", () => {
  assert.match(deepAnswer("thanks", faqs).text, /welcome/);
  assert.match(deepAnswer("Thank you!", faqs).text, /welcome/);
  assert.match(deepAnswer("ok", faqs).text, /Great/);
  assert.match(deepAnswer("bye", faqs).text, /Goodbye/);
});

test("out-of-scope topics are declined instead of getting a wrong FAQ", () => {
  for (const q of ["cancel my order", "I want to cancel", "change my delivery address", "payment failed", "is cash on delivery available"]) {
    assert.equal(isOutOfScope(q), true, q);
    assert.equal(quickAnswer(q, faqs), null, q);
    assert.equal(deepAnswer(q, faqs), null, q);
  }
  assert.equal(isOutOfScope("where is my order"), false);
});

test("deep tier understands everyday wording by intent, with priority", () => {
  const cases = {
    "can you tell me the status of my product ?": 1,
    "what is the status of my kettle": 1,
    "I haven't received my item": 1,
    "refund status": 3,
    "status of my refund": 3,
    "how do I return my product": 2,
    "my item is damaged": 2,
    "I want to exchange the kettle": 2,
  };
  for (const [q, faqId] of Object.entries(cases)) assert.equal(deepAnswer(q, faqs)?.faqId, faqId, q);
  assert.equal(detectIntent("what's the weather today"), null);
});
