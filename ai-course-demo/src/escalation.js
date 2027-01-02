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

// Small talk the deep tier can answer without any FAQ.
const SMALL_TALK = [
  [/\b(thanks|thank you|thx|dhanyavaad|shukriya)\b/, "You're welcome! 😊 Anything else I can help with?"],
  [/\b(bye|goodbye|see you)\b/, "Goodbye! 👋 Have a great day."],
  [/\bhow are you\b/, "I'm doing well, thanks for asking! How can I help with your order today?"],
  [/^(ok|okay|cool|great|fine|got it)[.!]*$/, "Great! Let me know if you have any other questions. 🙂"],
];

// Topics we have no FAQ for. Matching them to the nearest FAQ would give a wrong answer,
// so both tiers decline and the chain ends with a human.
const OUT_OF_SCOPE =
  /\b(cancel\w*|address|payment fail\w*|payment\s+(issue|problem)|cash on delivery|cod|invoice|bill|warranty|working hours|timings?|complain\w*)\b/;

export const isOutOfScope = (text) => OUT_OF_SCOPE.test(text.toLowerCase());

// Intent detection for the deep tier, checked in priority order: a specific intent (refund, return)
// wins over generic order words, so "refund status" is about refunds, not order tracking.
// faqWord picks the FAQ whose question contains that word (works for Supabase or demo FAQs).
const INTENTS = [
  { key: "refund", faqWord: "refund", pattern: /\b(refund\w*|money( back)?|reimburs\w*|cash ?back|charged|repay\w*|paid)\b/ },
  {
    key: "return",
    faqWord: "return",
    pattern: /\b(return\w*|send (it )?back|exchang\w*|replac\w*|wrong size|damaged|defective|broken)\b/,
  },
  {
    key: "order",
    faqWord: "order",
    pattern:
      /\b(orders?|status|track\w*|where|deliver\w*|arriv\w*|received?|parcel|package|shipment|shipping|courier|dispatch\w*|product|item|purchase|bought|kettle)\b/,
  },
];

export function detectIntent(text) {
  const lower = text.toLowerCase();
  return INTENTS.find((i) => i.pattern.test(lower)) ?? null;
}

export function expandSynonyms(text) {
  let t = text.toLowerCase();
  for (const [pattern, word] of SYNONYMS) t = t.replace(pattern, word);
  return t;
}

// Tier 1: strict match on the FAQ wording.
export function quickAnswer(text, faqs) {
  if (isOutOfScope(text)) return null;
  const f = bestFaq(text, faqs, 2);
  return f ? { text: f.answer, faqId: f.id } : null;
}

// Tier 2: broader match: small talk, greetings, intent detection, then a loose word match.
export function deepAnswer(text, faqs) {
  const lower = text.toLowerCase().trim();
  for (const [pattern, reply] of SMALL_TALK) if (pattern.test(lower)) return { text: reply, faqId: null };
  if (GREETING.test(lower)) {
    return { text: "Hello! 👋 Ask me about orders, returns or refunds.", faqId: null };
  }
  if (isOutOfScope(lower)) return null;
  const intent = detectIntent(lower);
  const byIntent = intent && faqs.find((f) => f.question.toLowerCase().includes(intent.faqWord));
  if (byIntent) return { text: byIntent.answer, faqId: byIntent.id };
  // Last try: loose word match after synonym expansion.
  const f = bestFaq(expandSynonyms(text), faqs, 1);
  return f ? { text: f.answer, faqId: f.id } : null;
}

// Try each tier in order. A tier fails if it returns nothing, throws, or runs out of time.
// Returns { answer, tier, trail } where trail records what happened at each step.
export async function escalate(question, tiers, onStep = () => {}) {
  const trail = [];
  for (const tier of tiers) {
    onStep(tier, trail); // trail so far, so the caller can say why it is escalating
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
