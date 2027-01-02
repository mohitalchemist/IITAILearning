const STOP_WORDS = new Set([
  "the", "and", "for", "you", "your", "are", "can", "how", "what", "when", "where",
  "will", "with", "from", "this", "that", "have", "does", "get", "my", "is", "do", "a", "an", "i",
]);

function words(text) {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
}

// Pick the FAQ (from Supabase, or the demo list) that shares the most words with the message.
// Words in the question count double. No AI is involved, just word matching.
// minScore: how strong the match must be (2 = strict, 1 = loose).
export function bestFaq(text, faqs, minScore = 2) {
  const asked = words(text);
  let best = null;
  let bestScore = 0;
  for (const f of faqs) {
    const q = new Set(words(f.question));
    const a = new Set(words(f.answer));
    const score = asked.reduce((s, w) => s + (q.has(w) ? 2 : a.has(w) ? 1 : 0), 0);
    if (score > bestScore) {
      best = f;
      bestScore = score;
    }
  }
  return bestScore >= minScore ? best : null;
}
