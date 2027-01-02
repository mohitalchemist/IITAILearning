// All data here is fictional, for demo purposes only.

export const faqs = [
  {
    id: 1,
    question: "Where is my order?",
    answer:
      "Orders usually arrive in 3–5 business days. You can track yours with the order number from your confirmation email (e.g. DEMO-1042).",
  },
  {
    id: 2,
    question: "How do I return an item?",
    answer:
      "You can return most items within 30 days. Start a return from 'My Orders' and print the prepaid label.",
  },
  {
    id: 3,
    question: "When will I get my refund?",
    answer:
      "Refunds are issued to the original payment method within 5–7 business days after we receive the return.",
  },
];

export const starterMessages = [
  { id: 1, from: "bot", text: "Namaste! I'm Sahaay, the ASahaay support assistant. How can I help today?" },
  { id: 2, from: "user", text: "Hi, I ordered a kettle last week (DEMO-1042)." },
  { id: 3, from: "bot", text: "Thanks, Priya! Order DEMO-1042 is out for delivery and should arrive tomorrow." },
];

// Canned replies chosen by keyword. No live AI is called.
export const cannedReplies = [
  { keywords: ["order", "track", "deliver", "where"], reply: faqs[0].answer },
  { keywords: ["return", "exchange"], reply: faqs[1].answer },
  { keywords: ["refund", "money"], reply: faqs[2].answer },
  { keywords: ["hi", "hello", "namaste"], reply: "Hello! Ask me about orders, returns or refunds." },
];

// Quick-reply buttons shown under the chat. `message` is what gets sent.
export const suggestionChips = [
  { label: "📦 Track my order", message: "Where is my order?" },
  { label: "↩️ Return an item", message: "How do I return an item?" },
  { label: "💰 Refund status", message: "When will I get my refund?" },
  { label: "👋 Say hello", message: "Hello!" },
  { label: "🙋 Talk to a person", message: "I want to talk to a person" },
];

export const fallbackReply =
  "I'm a demo assistant, so I only know about orders, returns and refunds. Try asking about one of those!";
