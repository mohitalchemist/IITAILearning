// Escalation chain for the chat:
//   Tier 1 ⚡ Quick answer  -> fails or times out ->
//   Tier 2 🔍 Deep search   -> fails or times out ->
//   Tier 3 🙋 Human in the loop (handled by the app).
// No AI is involved; the tiers are word matchers of increasing breadth.
import { bestFaq } from "./faqMatch.js";
import { withTimeout } from "./resilience.js";

// Everyday words mapped to the words our FAQs use.
const SYNONYMS = [
  [/\b(parcel|package|shipment|courier|dispatch\w*|deliver\w*|arriv\w*|track\w*|shipping)\b/g, "order"],
  [/\b(send (it )?back|exchange|replace\w*|wrong size|damaged)\b/g, "return"],
  [/\b(money( back)?|reimburs\w*|cash ?back|charged|repay\w*|paid)\b/g, "refund"],
];
const GREETING = /\b(hi|hello|hey|namaste|good (morning|afternoon|evening))\b/;

export function expandSynonyms(text) {
  let t = text.toLowerCase();
  for (const [pattern, word] of SYNONYMS) t = t.replace(pattern, word);
  return t;
}

// Tier 1: strict match on the FAQ wording.
export function quickAnswer(text, faqs) {
  const f = bestFaq(text, faqs, 2);
  return f ? { text: f.answer, faqId: f.id } : null;
}

// Tier 2: broader match: greetings, synonyms and a looser threshold.
export function deepAnswer(text, faqs) {
  if (GREETING.test(text.toLowerCase())) {
    return { text: "Hello! 👋 Ask me about orders, returns or refunds.", faqId: null };
  }
  const f = bestFaq(expandSynonyms(text), faqs, 1);
  return f ? { text: f.answer, faqId: f.id } : null;
}

// Try each tier in order. A tier fails if it returns nothing, throws, or runs out of time.
// Returns { answer, tier, trail } where trail records what happened at each step.
export async function escalate(question, tiers, onStep = () => {}) {
  const trail = [];
  for (const tier of tiers) {
    onStep(tier);
    let outcome;
    try {
      const answer = await withTimeout(Promise.resolve().then(() => tier.run(question)), tier.timeoutMs);
      if (answer) {
        trail.push({ key: tier.key, label: tier.label, outcome: "answered" });
        return { answer, tier, trail };
      }
      outcome = "no answer";
    } catch (e) {
      outcome = e?.code === "TIMEOUT" ? "timed out" : "failed";
    }
    trail.push({ key: tier.key, label: tier.label, outcome });
  }
  return { answer: null, tier: null, trail };
}

export const trailText = (trail) => trail.map((t) => `${t.label}: ${t.outcome}`).join(" → ");
