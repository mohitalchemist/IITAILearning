import { useEffect, useRef, useState } from "react";
import { cannedReplies, fallbackReply, faqs, starterMessages } from "./demoData.js";

function getReply(text) {
  const lower = text.toLowerCase();
  const match = cannedReplies.find((r) => r.keywords.some((k) => lower.includes(k)));
  return match ? match.reply : fallbackReply;
}

export default function App() {
  const [messages, setMessages] = useState(starterMessages);
  const [input, setInput] = useState("");
  const nextId = useRef(starterMessages.length + 1);
  const chatEnd = useRef(null);

  useEffect(() => {
    chatEnd.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages]);

  function send(text) {
    const trimmed = text.trim();
    if (!trimmed) return;
    const userMsg = { id: nextId.current++, from: "user", text: trimmed };
    const botMsg = { id: nextId.current++, from: "bot", text: getReply(trimmed) };
    setMessages((m) => [...m, userMsg, botMsg]);
    setInput("");
  }

  return (
    <div className="page">
      <header className="header">
        <div className="brand">
          <span className="logo">A</span>
          <span className="name">ASahaay</span>
        </div>
        <span className="demo-badge" title="All content on this page is fictional">
          DEMO DATA
        </span>
      </header>

      <main>
        <section className="hero">
          <h1>Help when you need it.</h1>
          <p>ASahaay answers common customer questions instantly. This is a demo with fictional data.</p>
        </section>

        <section className="faqs">
          <h2>Popular questions</h2>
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
            <span className="demo-badge small">Demo – canned replies</span>
          </div>
          <div className="messages">
            {messages.map((m) => (
              <div key={m.id} className={`bubble ${m.from}`}>
                {m.text}
              </div>
            ))}
            <div ref={chatEnd} />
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
  );
}
