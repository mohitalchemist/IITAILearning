import { useEffect, useRef, useState } from "react";
import {
  cannedReplies,
  fallbackReply,
  faqs as demoFaqs,
  starterMessages,
  suggestionChips,
} from "./demoData.js";
import { supabase } from "./supabaseClient.js";
import { bestFaq } from "./faqMatch.js";
import Fireworks from "./Fireworks.jsx";

const prefersReducedMotion =
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

const sourceLabels = {
  loading: "Loading FAQs…",
  supabase: "Loaded from Supabase",
  demo: "Built-in demo FAQs",
};

// Returns the reply text and which FAQ (if any) produced it.
function getReply(text, faqs) {
  const faq = bestFaq(text, faqs);
  if (faq) return { text: faq.answer, faqId: faq.id };
  const lower = text.toLowerCase();
  const match = cannedReplies.find((r) => r.keywords.some((k) => lower.includes(k)));
  return { text: match ? match.reply : fallbackReply, faqId: null };
}

const feedbackLabels = {
  saved: "Thanks for your feedback! 🙏",
};

export default function App() {
  const [messages, setMessages] = useState(starterMessages);
  const [input, setInput] = useState("");
  const nextId = useRef(starterMessages.length + 1);
  const chatEnd = useRef(null);
  const [faqs, setFaqs] = useState(demoFaqs);
  const [faqSource, setFaqSource] = useState(supabase ? "loading" : "demo");
  const [fireworksOn, setFireworksOn] = useState(!prefersReducedMotion);

  // Load published FAQs from Supabase; keep the built-in demo FAQs on any problem.
  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    supabase
      .from("faq_entries")
      .select("id, question, answer")
      .eq("is_published", true)
      .order("id")
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error || !data?.length) {
          setFaqSource("demo");
          return;
        }
        setFaqs(data);
        setFaqSource("supabase");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    chatEnd.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages]);

  function send(text) {
    const trimmed = text.trim();
    if (!trimmed) return;
    const userMsg = { id: nextId.current++, from: "user", text: trimmed };
    const reply = getReply(trimmed, faqs);
    const botMsg = {
      id: nextId.current++,
      from: "bot",
      text: reply.text,
      faqId: reply.faqId,
      askedText: trimmed,
      rateable: true,
      vote: null, // "up" | "down"
      feedback: null, // "saved" once voted
    };
    setMessages((m) => [...m, userMsg, botMsg]);
    setInput("");
  }

  function updateMessage(id, changes) {
    setMessages((list) => list.map((m) => (m.id === id ? { ...m, ...changes } : m)));
  }

  // Save a thumbs up/down to Supabase (insert-only table; see the migration).
  async function rate(msg, helpful) {
    if (msg.vote) return;
    // The visitor always sees the thank-you right away; saving happens in the background.
    updateMessage(msg.id, { vote: helpful ? "up" : "down", feedback: "saved" });
    if (!supabase) return;
    const { error } = await supabase.from("answer_feedback").insert({
      user_message: msg.askedText.slice(0, 300),
      faq_id: msg.faqId,
      answer: msg.text.slice(0, 1000),
      helpful,
    });
    if (error) console.warn("Feedback not saved:", error.message);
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
            <span className={`source-label ${faqSource}`}>{sourceLabels[faqSource]}</span>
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
            <span className="demo-badge small">Demo – answers from FAQs</span>
          </div>
          <div className="messages">
            {messages.map((m) => (
              <div key={m.id} className={`msg ${m.from}`}>
                <div className={`bubble ${m.from}`}>{m.text}</div>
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
            ))}
            <div ref={chatEnd} />
          </div>
          <div className="chips" aria-label="Suggested questions">
            {suggestionChips.map((c) => (
              <button key={c.label} className="chip" onClick={() => send(c.message)}>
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
            <button type="submit" disabled={!input.trim()}>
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
