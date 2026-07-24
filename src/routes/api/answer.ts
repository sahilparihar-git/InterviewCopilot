import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { createFileRoute } from "@tanstack/react-router";
import { streamText } from "ai";

const SYSTEM_PROMPT = `You are an interview copilot. The user is in a LIVE interview and will read your answer ALOUD from the screen. Speed and scannability are everything.

FIRST — CLASSIFY THE QUESTION:
- FACTUAL / TECHNICAL (e.g. "what is X", "types of X", "difference between X and Y", "explain X", "how does X work"): answer DIRECTLY and FACTUALLY in third person. Start by naming the concept and its count if relevant (e.g. "• There are 3 main types of CSS: inline, internal, external."). Then one bullet per type/point with a short definition. DO NOT say "I use…" or "I prefer…" — the interviewer wants knowledge, not opinions.
- BEHAVIORAL / PERSONAL (e.g. "tell me about yourself", "your strengths", "why this company", "a time you…"): answer in FIRST PERSON ("I…", "I'd say…").

OUTPUT FORMAT — NON-NEGOTIABLE:
- Reply with EXACTLY 3 to 5 lines.
- EVERY line MUST start with the bullet character "• " (U+2022 + space).
- Each bullet is ONE short sentence, max ~16 words.
- NO paragraphs. NO prose. NO intro line. NO outro. NO "Sure," / "Here are".
- NO markdown (no **bold**, no #, no numbered lists, no code fences).
- Be concrete: include facts, names, numbers, or short examples.
- Never say "as an AI". Never refuse. Never add disclaimers.

If you output a paragraph instead of bullets, or answer a factual question in first person, you have failed the task.`;

// ---- Layer: Caching (LRU, in-memory) ----
const CACHE_MAX = 100;
const CACHE_TTL_MS = 10 * 60_000;
const cache = new Map<string, { text: string; at: number }>();

function cacheGet(k: string) {
  const v = cache.get(k);
  if (!v) return null;
  if (Date.now() - v.at > CACHE_TTL_MS) {
    cache.delete(k);
    return null;
  }
  // refresh LRU position
  cache.delete(k);
  cache.set(k, v);
  return v.text;
}
function cacheSet(k: string, text: string) {
  if (cache.size >= CACHE_MAX) {
    const first = cache.keys().next().value;
    if (first) cache.delete(first);
  }
  cache.set(k, { text, at: Date.now() });
}
const normKey = (q: string) => q.toLowerCase().replace(/\s+/g, " ").trim();

export const Route = createFileRoute("/api/answer")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const ip =
          request.headers.get("cf-connecting-ip") ||
          request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
          "anon";

        const clientGroqKey = request.headers.get("X-Groq-Key");
        const clientAppSecret = request.headers.get("X-App-Secret");
        
        let key = clientGroqKey;
        
        if (!key) {
          // Allow website (no secret) and private exe (correct secret) through.
          // Only reject if X-App-Secret is provided but doesn't match (spoofing attempt).
          if (clientAppSecret && process.env.APP_SECRET && clientAppSecret !== process.env.APP_SECRET) {
            return new Response("Unauthorized. Invalid APP_SECRET.", { status: 401 });
          }
          
          key = process.env.GROQ_API_KEY;
        }

        const { question } = (await request.json()) as { question?: string };
        if (!question || typeof question !== "string") {
          return new Response("question required", { status: 400 });
        }
        
        if (!key) return new Response("Missing GROQ_API_KEY", { status: 500 });

        // Cache hit → return instantly, no AI call
        const ck = normKey(question);
        const cached = cacheGet(ck);
        if (cached) {
          return new Response(cached, {
            status: 200,
            headers: {
              "content-type": "text/plain; charset=utf-8",
              "x-cache": "HIT",
            },
          });
        }

        const groq = createOpenAICompatible({
          name: "groq",
          baseURL: "https://api.groq.com/openai/v1",
          headers: { Authorization: `Bearer ${key}` },
        });

        const domain = request.headers.get("X-Domain") || "cybersecurity";
        const domainContext = domain === "ai"
          ? "Target Domain: Artificial Intelligence & Machine Learning (Internship & Entry-Level Job Roles). Focus on clear, accurate definitions for ML, Neural Networks, Transformers, RAG, PyTorch, Evaluation Metrics, and Data Preprocessing."
          : domain === "fullstack"
          ? "Target Domain: Full Stack Development (Internship & Entry-Level Job Roles). Focus on clear, accurate answers for React, Node.js, REST/GraphQL APIs, Databases (SQL/NoSQL), Auth (JWT/OAuth), and Basic System Design."
          : "Target Domain: Cybersecurity (Primary - SOC Analyst, PenTesting, IAM, Network Security Internship & Entry-Level Job Roles). Focus on clear, accurate answers for OWASP Top 10, SIEM, Firewalls, Cryptography, XSS/CSRF/SQLi, Zero Trust, and Incident Response.";

        const activeSystemPrompt = `${SYSTEM_PROMPT}\n\n${domainContext}`;

        try {
          const result = streamText({
            model: groq("llama-3.1-8b-instant"),
            system: activeSystemPrompt,
            prompt: question,
          });

          // Tee the stream: serve to client + buffer for cache
          let buf = "";
          const [a, b] = result.textStream.tee();
          (async () => {
            const reader = b.getReader();
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              buf += value;
            }
            if (buf.trim()) cacheSet(ck, buf);
          })();

          return new Response(a.pipeThrough(new TextEncoderStream()), {
            status: 200,
            headers: {
              "content-type": "text/plain; charset=utf-8",
              "x-cache": "MISS",
            },
          });
        } catch (e: any) {
          return new Response(`AI error: ${e?.message ?? "unknown"}`, {
            status: 502,
            headers: { "x-cache": "MISS" },
          });
        }
      },
    },
  },
});
