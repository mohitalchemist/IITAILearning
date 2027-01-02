import { useCallback, useEffect, useRef, useState } from "react";
import { faqs as demoFaqs, starterMessages, suggestionChips } from "./demoData.js";
import { supabase } from "./supabaseClient.js";
import Fireworks from "./Fireworks.jsx";
import { deepAnswer, escalate, quickAnswer, trailText } from "./escalation.js";
import {
  FAQ_TIMEOUT_MS,
  SIMULATE,
  flushFeedback,
  loadFaqCache,
  pendingFeedback,
  queueFeedback,
  saveFaqCache,
  withTimeout,
} from "./resilience.js";

const prefersReducedMotion =
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

const sourceLabels = {
  loading: "Loading FAQs…",
  supabase: "Loaded from Supabase",
  cached: "Saved copy of FAQs",
  demo: "Built-in demo FAQs",
};

const HUMAN_WORDS = /\b(human|agent|person|representative|someone|customer care)\b/;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const supabaseDown = SIMULATE === "outage" || SIMULATE === "slow";
const SIMULATE_LABELS = {
  outage: "a Supabase outage",
  slow: "a slow Supabase and a slow quick-answer tier",
  botdown: "a chatbot failure (both answer tiers fail)",
};

// FAQ loading: first attempt, then one retry with more time, then saved copy, then built-in FAQs.
const LOAD_ATTEMPTS_MS = [FAQ_TIMEOUT_MS, FAQ_TIMEOUT_MS * 2];

// The chat's escalation chain. Tier 3 (a human) is offered by the app when both fail.
function chatTiers(faqs) {
  return [
    {
      key: "quick",
      label: "⚡ Quick answer",
      timeoutMs: 1500,
      // ?simulate=slow or botdown: the quick tier hangs, so it times out.
      run: (q) => (SIMULATE === "slow" || SIMULATE === "botdown" ? new Promise(() => {}) : quickAnswer(q, faqs)),
    },
    {
      key: "deep",
      label: "🔍 Deep search",
      timeoutMs: 3000,
      run: async (q) => {
        await sleep(700); // broader search is slower
        if (SIMULATE === "botdown") throw new Error("Simulated deep-search failure");
        return deepAnswer(q, faqs);
      },
    },
  ];
}

// "⏱️ ⚡ Quick answer timed out after 1.5s", "⚡ Quick answer found no match", ...
function escalationReason(step) {
  const tier = chatTierMeta[step.key];
  if (step.outcome === "timed out") return `⏱️ ${step.label} timed out after ${tier.timeoutMs / 1000}s`;
  if (step.outcome === "failed") return `⚠️ ${step.label} failed`;
  return `${step.label} found no match`;
}
const chatTierMeta = Object.fromEntries(chatTiers([]).map((t) => [t.key, t]));

const HANDOFF_TEXT =
  "Sorry, I couldn't find an answer to that. 😔 Would you like to talk to a person from our support team?";
const HUMAN_TEXT =
  "Connecting you to a support agent… (demo)\n" +
  "In a real product this would open a ticket for a human agent. You can also reach the (fictional) team at " +
  "support@asahaay.example or 1800-000-0000, Mon–Sat 9am–6pm.";

const feedbackLabels = {
  saved: "Thanks for your feedback! 🙏",
  queued: "Thanks for your feedback! 🙏 (will sync when we're back online)",
};

// Send one feedback row to Supabase. Returns true if saved.
async function sendFeedback(row) {
  if (!supabase || supabaseDown) return false; // simulated outage: behave like Supabase is down
  try {
    const { error } = await withTimeout(supabase.from("answer_feedback").insert(row), 8000);
    if (error && error.code !== "23505") {
      console.warn("Feedback not saved yet:", error.message);
      return false;
    }
    return true;
  } catch (e) {
    console.warn("Feedback not saved yet:", e.message);
    return false;
  }
}

export default function App() {
  const [messages, setMessages] = useState(starterMessages);
  const [input, setInput] = useState("");
  const nextId = useRef(starterMessages.length + 1);
  const chatEnd = useRef(null);
  const [faqs, setFaqs] = useState(demoFaqs);
  const [faqSource, setFaqSource] = useState(supabase ? "loading" : "demo");
  const [faqReason, setFaqReason] = useState(supabase ? "" : "Supabase not configured");
  const [fireworksOn, setFireworksOn] = useState(!prefersReducedMotion);
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  const [pendingVotes, setPendingVotes] = useState(() => pendingFeedback().length);
  const [busy, setBusy] = useState(false);

  // Load FAQs with fallbacks: live Supabase -> saved copy from last visit -> built-in demo FAQs.
  const loadFaqs = useCallback(async () => {
    if (!supabase) return;
    setFaqSource("loading");
    let lastError;
    for (const [i, ms] of LOAD_ATTEMPTS_MS.entries()) {
      if (i > 0) setFaqReason(`retrying (attempt ${i + 1})…`);
      try {
        let query;
        if (SIMULATE === "outage") query = Promise.resolve({ data: null, error: { message: "Simulated outage" } });
        else if (SIMULATE === "slow") query = new Promise(() => {}); // never answers -> timeout
        else query = supabase.from("faq_entries").select("id, question, answer").eq("is_published", true).order("id");
        const { data, error } = await withTimeout(query, ms);
        if (error || !data?.length) throw error ?? new Error("No published FAQs");
        setFaqs(data);
        setFaqSource("supabase");
        setFaqReason("");
        saveFaqCache(data);
        return;
      } catch (err) {
        lastError = err;
        if (!navigator.onLine) break; // no point retrying while offline
      }
    }
    {
      const reason = !navigator.onLine
        ? "you're offline"
        : lastError?.code === "TIMEOUT"
          ? `Supabase timed out twice`
          : "Supabase unavailable after 2 attempts";
      const cache = loadFaqCache();
      setFaqs(cache ? cache.faqs : demoFaqs);
      setFaqSource(cache ? "cached" : "demo");
      setFaqReason(reason);
    }
  }, []);

  // Re-send any votes that failed earlier.
  const syncVotes = useCallback(async () => {
    if (!pendingFeedback().length) return;
    await flushFeedback(async (row) => ((await sendFeedback(row)) ? { error: null } : { error: { message: "not sent" } }));
    setPendingVotes(pendingFeedback().length);
  }, []);

  useEffect(() => {
    loadFaqs();
    syncVotes();
  }, [loadFaqs, syncVotes]);

  // Offline banner, and retry everything when the connection comes back.
  useEffect(() => {
    const goOnline = () => {
      setOnline(true);
      syncVotes();
      loadFaqs();
    };
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, [loadFaqs, syncVotes]);

  // While votes are waiting, retry every 30 seconds.
  useEffect(() => {
    if (!pendingVotes) return;
    const timer = setInterval(syncVotes, 30000);
    return () => clearInterval(timer);
  }, [pendingVotes, syncVotes]);

  useEffect(() => {
    chatEnd.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages]);

  async function send(text) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    setInput("");
    const userMsg = { id: nextId.current++, from: "user", text: trimmed };

    // Asked for a person directly: skip straight to the human tier.
    if (HUMAN_WORDS.test(trimmed.toLowerCase())) {
      setMessages((m) => [...m, userMsg, { id: nextId.current++, from: "bot", text: HUMAN_TEXT, route: "🙋 Human in the loop" }]);
      return;
    }

    const botId = nextId.current++;
    setMessages((m) => [
      // An older "talk to a person?" offer expires once the conversation moves on.
      ...m.map((x) => (x.handoff === "offered" ? { ...x, handoff: "expired" } : x)),
      userMsg,
      { id: botId, from: "bot", pending: true, text: "⚡ Looking for a quick answer…" },
    ]);
    setBusy(true);
    const result = await escalate(trimmed, chatTiers(faqs), (tier, trail) => {
      const prev = trail[trail.length - 1];
      if (!prev) return;
      // Leave a visible note in the chat explaining the escalation, before the answer.
      addNoteBefore(botId, `${escalationReason(prev)} → escalating to ${tier.label}…`);
      updateMessage(botId, { text: `${tier.label}: searching…` });
    });
    setBusy(false);

    if (result.answer) {
      updateMessage(botId, {
        pending: false,
        text: result.answer.text,
        route: trailText(result.trail),
        faqId: result.answer.faqId,
        askedText: trimmed,
        rateable: true,
        vote: null, // "up" | "down"
        feedback: null, // "saved" | "queued" once voted
      });
    } else {
      // Both automated tiers failed: escalate to a human.
      addNoteBefore(botId, `${escalationReason(result.trail[result.trail.length - 1])} → handing over to 🙋 a person`);
      updateMessage(botId, {
        pending: false,
        text: HANDOFF_TEXT,
        route: trailText(result.trail) + " → 🙋 Human in the loop",
        handoff: "offered",
      });
    }
  }

  // Insert a small system note just above a given message.
  function addNoteBefore(id, text) {
    setMessages((list) => {
      const i = list.findIndex((m) => m.id === id);
      const note = { id: nextId.current++, from: "system", text };
      return i < 0 ? [...list, note] : [...list.slice(0, i), note, ...list.slice(i)];
    });
  }

  function answerHandoff(msg, wantsHuman) {
    updateMessage(msg.id, { handoff: wantsHuman ? "human" : "declined" });
    const text = wantsHuman ? HUMAN_TEXT : "No problem! Try asking about orders, returns or refunds. 🙂";
    setMessages((m) => [
      ...m,
      { id: nextId.current++, from: "user", text: wantsHuman ? "🙋 Talk to a person" : "Keep chatting" },
      { id: nextId.current++, from: "bot", text, route: wantsHuman ? "🙋 Human in the loop" : undefined },
    ]);
  }

  function updateMessage(id, changes) {
    setMessages((list) => list.map((m) => (m.id === id ? { ...m, ...changes } : m)));
  }

  // Save a thumbs up/down to Supabase (insert-only table). If that fails, keep it and retry later.
  async function rate(msg, helpful) {
    if (msg.vote) return;
    // The visitor always sees the thank-you right away; saving happens in the background.
    updateMessage(msg.id, { vote: helpful ? "up" : "down", feedback: "saved" });
    const row = {
      id: crypto.randomUUID(), // lets a retry recognise a vote that was already saved
      user_message: msg.askedText.slice(0, 300),
      faq_id: msg.faqId,
      answer: msg.text.slice(0, 1000),
      helpful,
    };
    if (await sendFeedback(row)) return;
    setPendingVotes(queueFeedback(row));
    updateMessage(msg.id, { feedback: "queued" });
  }

  return (
    <>
    <Fireworks running={fireworksOn} />
    <div className="page">
      <header className="header">
        <div className="brand">
          <span className="logo">A</span>
          <span className="name">ASahaay</span>
        </div>
        <div className="header-actions">
          <button
            className="fx-toggle"
            onClick={() => setFireworksOn((on) => !on)}
            aria-pressed={fireworksOn}
            title="Turn the fireworks on or off"
          >
            🎆 Fireworks: {fireworksOn ? "On" : "Off"}
          </button>
          <span className="demo-badge" title="All content on this page is fictional">
            DEMO DATA
          </span>
        </div>
      </header>

      {!online && (
        <div className="offline-banner" role="status">
          📴 You&apos;re offline. Showing saved answers; feedback will sync when you&apos;re back online.
        </div>
      )}
      {SIMULATE && (
        <div className="simulate-banner" role="status">
          🧪 Demo mode: simulating {SIMULATE_LABELS[SIMULATE] ?? SIMULATE}. Remove{" "}
          <code>?simulate={SIMULATE}</code> from the address to go back to normal.
        </div>
      )}

      <div className="festive-banner" role="status">
        <span className="festive-text">✨ Advance Wishes for a Happy New Year 2027! ✨</span>
        <span className="festive-sub">May 2027 bring you joy, health and success. Warm wishes from the ASahaay team</span>
      </div>

      <main>
        <section className="hero">
          <h1>Help when you need it.</h1>
          <p>ASahaay answers common customer questions instantly. This is a demo with fictional data.</p>
        </section>

        <section className="faqs">
          <div className="faq-header">
            <h2>Popular questions</h2>
            <span className="source-wrap">
              <span className={`source-label ${faqSource}`} title={faqReason || undefined}>
                {sourceLabels[faqSource]}
                {faqReason && ` · ${faqReason}`}
              </span>
              {(faqSource === "cached" || faqSource === "demo") && supabase && (
                <button className="retry" onClick={loadFaqs}>
                  ↻ Retry
                </button>
              )}
            </span>
          </div>
          <div className="faq-grid">
            {faqs.map((f) => (
              <button key={f.id} className="faq-card" onClick={() => send(f.question)}>
                <h3>{f.question}</h3>
                <p>{f.answer}</p>
                <span className="ask">Ask in chat →</span>
              </button>
            ))}
          </div>
        </section>

        <section className="chat">
          <div className="chat-header">
            <h2>Chat with Sahaay</h2>
            <span className="chat-badges">
              {pendingVotes > 0 && (
                <span className="pending-note" title="Saved in your browser; sent automatically when Supabase is reachable">
                  ⏳ {pendingVotes} vote{pendingVotes === 1 ? "" : "s"} waiting to sync
                </span>
              )}
              <label className="mode-picker">
                Demo mode
                <select
                  value={SIMULATE ?? ""}
                  onChange={(e) => {
                    // Reload with ?simulate=<mode> so every part of the app starts in that mode.
                    const url = new URL(window.location.href);
                    if (e.target.value) url.searchParams.set("simulate", e.target.value);
                    else url.searchParams.delete("simulate");
                    window.location.href = url.toString();
                  }}
                >
                  <option value="">Normal</option>
                  <option value="slow">Slow (⚡ times out → 🔍)</option>
                  <option value="botdown">Bot down (→ 🙋 human)</option>
                  <option value="outage">Database outage</option>
                </select>
              </label>
            </span>
          </div>
          <div className="messages">
            {messages.map((m) => (
              m.from === "system" ? (
                <div key={m.id} className="sys-note" role="status">
                  {m.text}
                </div>
              ) : (
              <div key={m.id} className={`msg ${m.from}`}>
                <div className={`bubble ${m.from} ${m.pending ? "pending" : ""}`}>{m.text}</div>
                {m.route && <div className="route">{m.route}</div>}
                {m.handoff === "offered" && (
                  <div className="handoff">
                    <button className="chip" onClick={() => answerHandoff(m, true)}>
                      🙋 Talk to a person
                    </button>
                    <button className="chip" onClick={() => answerHandoff(m, false)}>
                      Keep chatting
                    </button>
                  </div>
                )}
                {m.rateable && (
                  <div className="feedback">
                    <span>Was this helpful?</span>
                    <button
                      className={`vote ${m.vote === "up" ? "chosen" : ""}`}
                      onClick={() => rate(m, true)}
                      disabled={!!m.vote}
                      aria-label="Helpful"
                    >
                      👍
                    </button>
                    <button
                      className={`vote ${m.vote === "down" ? "chosen" : ""}`}
                      onClick={() => rate(m, false)}
                      disabled={!!m.vote}
                      aria-label="Not helpful"
                    >
                      👎
                    </button>
                    {m.feedback && <span className={`fb-status ${m.feedback}`}>{feedbackLabels[m.feedback]}</span>}
                  </div>
                )}
              </div>
              )
            ))}
            <div ref={chatEnd} />
          </div>
          <div className="chips" aria-label="Suggested questions">
            {suggestionChips.map((c) => (
              <button key={c.label} className="chip" onClick={() => send(c.message)} disabled={busy}>
                {c.label}
              </button>
            ))}
          </div>
          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Type a message, e.g. 'How do I return an item?'"
              aria-label="Message"
            />
            <button type="submit" disabled={!input.trim() || busy}>
              Send
            </button>
          </form>
        </section>
      </main>

      <footer className="footer">ASahaay demo · fictional data only · no real customers or orders</footer>
    </div>
    </>
  );
}
