import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/transcribe")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const formData = await request.formData();
          const audioFile = formData.get("audio");

          if (!audioFile || !(audioFile instanceof Blob)) {
            return new Response("Missing audio file", { status: 400 });
          }

          const clientGroqKey = request.headers.get("X-Groq-Key");
          const clientAppSecret = request.headers.get("X-App-Secret");
          
          let apiKey = clientGroqKey;
          
          if (!apiKey) {
            // Allow website (no secret) and private exe (correct secret) through.
            // Only reject if X-App-Secret is provided but doesn't match (spoofing attempt).
            if (clientAppSecret && process.env.APP_SECRET && clientAppSecret !== process.env.APP_SECRET) {
              return new Response("Unauthorized. Invalid APP_SECRET.", { status: 401 });
            }
            apiKey = process.env.GROQ_API_KEY;
          }

          if (!apiKey) {
            return new Response("Groq API key not provided or configured", { status: 500 });
          }

          const domainHeader = request.headers.get("X-Domain") || "cybersecurity";
          const domainVocab = domainHeader === "ai" 
            ? "Artificial Intelligence, Machine Learning, Deep Learning, PyTorch, LLM, RAG, Neural Network, Overfitting, Transformer, Fine-tuning, NLP, Computer Vision."
            : domainHeader === "fullstack"
            ? "Full Stack, React, TypeScript, Node.js, Express, REST API, GraphQL, SQL, NoSQL, MongoDB, PostgreSQL, Docker, Kubernetes, Microservices."
            : "Cybersecurity, SOC Analyst, Penetration Testing, Ethical Hacking, SIEM, Splunk, Wireshark, Nmap, Metasploit, OWASP Top 10, XSS, CSRF, SQL Injection, Zero Trust, Firewall, Cryptography, AES, RSA, SHA-256, IAM, OAuth2, SAML, CVE, CVSS, Incident Response, DFIR, EDR, Buffer Overflow.";

          // Groq Whisper API expects a multipart form containing 'file' and 'model'
          const groqFormData = new FormData();
          groqFormData.append("file", audioFile, "recording.webm");
          groqFormData.append("model", "whisper-large-v3-turbo");
          groqFormData.append("prompt", domainVocab);
          groqFormData.append("response_format", "json");

          const response = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
            method: "POST",
            headers: {
              "Authorization": `Bearer ${apiKey}`,
            },
            body: groqFormData,
          });

          if (!response.ok) {
            const errText = await response.text();
            console.error("Groq Whisper API error:", errText);
            let msg = "Failed to transcribe audio";
            try {
              const parsed = JSON.parse(errText);
              if (parsed?.error?.message) msg = `Transcribe error: ${parsed.error.message}`;
            } catch {
              if (errText) msg = errText;
            }
            return new Response(msg, { status: response.status });
          }

          const data = await response.json();
          return new Response(JSON.stringify({ text: data.text }), {
            headers: { "Content-Type": "application/json" },
          });
        } catch (error) {
          console.error("Transcription error:", error);
          return new Response("Internal server error", { status: 500 });
        }
      },
    },
  },
});
