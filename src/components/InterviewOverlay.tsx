import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, Shield, ShieldOff, Square, X, Minimize2, Key } from "lucide-react";
import { InterviewDomain, searchPreloadedKnowledge } from "../lib/domainKnowledge";



declare global {
  interface Window {
    SpeechRecognition?: any;
    webkitSpeechRecognition?: any;
    copilot?: {
      onStealthChange?: (cb: (v: boolean) => void) => () => void;
      toggleStealth?: () => Promise<boolean>;
      toggleHide?: () => Promise<void>;
      minimize?: () => Promise<void>;
      maximize?: () => Promise<void>;
      close?: () => Promise<void>;
      moveWindow?: (deltaX: number, deltaY: number) => void;
      isPublic?: () => boolean;
    };
  }
}

const IS_PUBLIC_BUILD =
  import.meta.env.VITE_PUBLIC_BUILD === "true" ||
  (typeof window !== "undefined" &&
    window.copilot != null &&
    typeof window.copilot.isPublic === "function" &&
    window.copilot.isPublic());

const APP_SECRET = import.meta.env.VITE_APP_SECRET || "";

export function InterviewOverlay() {
  const [listening, setListening] = useState(false);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [opacity, setOpacity] = useState(95);
  const [online, setOnline] = useState(true);
  const [isElectron, setIsElectron] = useState(false);
  const [stealth, setStealth] = useState(true);
  const [domain, setDomain] = useState<InterviewDomain>("cybersecurity");
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [groqKey, setGroqKey] = useState("");

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const abortRef = useRef<AbortController | null>(null);
  const listeningRef = useRef(false);


  useEffect(() => { listeningRef.current = listening; }, [listening]);

  useEffect(() => {
    const k = localStorage.getItem("groq_api_key");
    if (k) setGroqKey(k);
    else if (IS_PUBLIC_BUILD) setShowKeyInput(true);
    const savedDomain = localStorage.getItem("interview_domain") as InterviewDomain;
    if (savedDomain) setDomain(savedDomain);
    const savedOpacity = localStorage.getItem("overlay_opacity");
    if (savedOpacity !== null) {
      const n = Number(savedOpacity);
      if (!Number.isNaN(n) && n >= 0 && n <= 100) setOpacity(n);
    }
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined" && window.copilot != null) {
      setIsElectron(true);
    }
    if (!window.copilot?.onStealthChange) return;
    const u1 = window.copilot.onStealthChange((v) => setStealth(v));
    return () => { u1?.(); };
  }, []);

  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);

  const changeDomain = (d: InterviewDomain) => {
    setDomain(d);
    localStorage.setItem("interview_domain", d);
  };

  const getHeaders = () => {
    const h: Record<string, string> = { "X-Domain": domain };
    if (IS_PUBLIC_BUILD) {
      const k = localStorage.getItem("groq_api_key")?.trim();
      if (k) h["X-Groq-Key"] = k;
    } else {
      if (APP_SECRET) h["X-App-Secret"] = APP_SECRET;
    }
    return h;
  };

  // Header drag logic removed because Electron natively supports WebkitAppRegion: "drag"

  const askAI = useCallback(async (q: string) => {
    if (!q.trim()) return;
    const cached = searchPreloadedKnowledge(q, domain);
    if (cached) {
      setAnswer(cached);
      return;
    }
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setAnswer("");
    setStreaming(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/answer", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getHeaders() },
        body: JSON.stringify({ question: q }),
        signal: ctrl.signal,
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        setErrorMsg(errText || `Error ${res.status}`);
        setStreaming(false);
        return;
      }
      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let full = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const text = decoder.decode(value, { stream: true });
        full += text;
        setAnswer(full);
      }
    } catch (err: any) {
      if (err.name !== "AbortError") setErrorMsg(err.message);
    } finally {
      setStreaming(false);
    }
  }, [domain]);

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunksRef.current = [];
      const mr = new MediaRecorder(stream, { mimeType: "audio/webm" });
      mediaRecorderRef.current = mr;
      
      mr.ondataavailable = (e) => { 
        if (e.data.size > 0) {
          audioChunksRef.current.push(e.data); 
          if (listeningRef.current) {
            const currentChunks = [...audioChunksRef.current];
            const audioBlob = new Blob(currentChunks, { type: "audio/webm" });
            transcribeInterim(audioBlob);
          }
        }
      };
      
      mr.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        await transcribeAudio(blob);
      };
      
      // Emit data every 2.5 seconds to simulate live transcription
      mr.start(2500);
      setListening(true);
    } catch (err: any) {
      setErrorMsg("Mic error: " + err.message);
    }
  };

  const stopRecording = () => {
    mediaRecorderRef.current?.stop();
    setListening(false);
  };

  const transcribeInterim = async (blob: Blob) => {
    try {
      const fd = new FormData();
      fd.append("audio", blob, "audio.webm");
      fd.append("domain", domain);
      const res = await fetch("/api/transcribe", { method: "POST", headers: getHeaders(), body: fd });
      if (res.ok) {
        const data = await res.json();
        if (data.text && data.text.trim() !== "") {
          setQuestion(data.text);
        }
      } else if (res.status === 401 || res.status === 500) {
        const errText = await res.text().catch(() => "");
        if (errText) setErrorMsg(errText);
      }
    } catch (err) {
      // Ignore interim transcription errors
    }
  };

  const transcribeAudio = async (blob: Blob) => {
    setProcessing(true);
    setErrorMsg(null);
    try {
      const fd = new FormData();
      fd.append("audio", blob, "audio.webm");
      fd.append("domain", domain);
      const res = await fetch("/api/transcribe", { method: "POST", headers: getHeaders(), body: fd });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        setErrorMsg(errText || `Transcribe error ${res.status}`);
        return;
      }
      const data = await res.json();
      const text = data.text?.trim() ?? "";
      if (text) {
        setQuestion(text);
        // Auto-submit: transcribe then immediately get the AI answer
        await askAI(text);
      } else {
        setErrorMsg("No speech detected.");
      }
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setProcessing(false);
    }
  };

  const handleToggle = () => {
    if (listening) stopRecording();
    else startRecording();
  };

  const handleTextKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (question.trim()) askAI(question);
    }
  };

  const status = listening ? "Listening…" : processing ? "Processing…" : streaming ? "Answering…" : "Ready";

  const alpha = opacity / 100;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: `rgba(20, 20, 20, ${alpha})`, // Fades the background, keeps text opaque
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        fontFamily: "system-ui, -apple-system, sans-serif",
      }}
    >
      {/* ── HEADER ── */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          padding: "6px 10px",
          background: `rgba(30, 30, 30, ${Math.max(alpha, 0.05)})`,
          borderBottom: `1px solid rgba(255,255,255,${0.08 * Math.max(alpha, 0.2)})`,
          cursor: "move",
          userSelect: "none",
          WebkitAppRegion: "drag",
          flexShrink: 0,
        } as React.CSSProperties}
      >
        <div style={{
          width: 8, height: 8, borderRadius: "50%",
          background: listening ? "#e74c3c" : "#555",
          flexShrink: 0,
          animation: listening ? "pulse 1s infinite" : "none",
        }} />
        <span style={{ fontSize: 11, fontWeight: 600, color: "#ddd", letterSpacing: 1, textTransform: "uppercase", WebkitAppRegion: "drag" } as React.CSSProperties}>
          Interview Copilot
        </span>
        <span style={{ fontSize: 10, color: online ? "#4ade80" : "#f87171", WebkitAppRegion: "drag" } as React.CSSProperties}>
          {online ? "● Online" : "○ Offline"}
        </span>
        <div style={{ flex: 1 }} />
        <div style={{ display: "flex", alignItems: "center", gap: 4, WebkitAppRegion: "no-drag" } as React.CSSProperties}>
          {/* Stealth toggle */}
          {isElectron && (
            <button
              onClick={() => window.copilot?.toggleStealth?.()}
              title={stealth ? "Hidden from screen share" : "Visible in screen share"}
              style={{
                WebkitAppRegion: "no-drag",
                background: stealth ? "#1a3a2a" : "#3a1f1f",
                color: stealth ? "#4ade80" : "#f87171",
                border: `1px solid ${stealth ? "#2d5a3d" : "#5a2f2f"}`,
                borderRadius: 4, padding: "2px 6px", fontSize: 10, cursor: "pointer", display: "flex", alignItems: "center", gap: 3,
              }}
            >
              {stealth ? <ShieldOff size={10} /> : <Shield size={10} />}
              {stealth ? "Hidden" : "Visible"}
            </button>
          )}



          {/* API Key toggle (Public BYOK build) */}
          {IS_PUBLIC_BUILD && (
            <button
              onClick={() => setShowKeyInput(v => !v)}
              title="Set Groq API Key"
              style={{
                WebkitAppRegion: "no-drag",
                background: showKeyInput ? "#1e3a5f" : groqKey.trim() ? "#1a3a2a" : "#3a2a1a",
                color: showKeyInput ? "#93c5fd" : groqKey.trim() ? "#4ade80" : "#fbbf24",
                border: `1px solid ${showKeyInput ? "#3b82f6" : groqKey.trim() ? "#2d5a3d" : "#78350f"}`,
                borderRadius: 4, padding: "2px 6px", fontSize: 10, cursor: "pointer", display: "flex", alignItems: "center", gap: 3,
              } as React.CSSProperties}
            >
              <Key size={10} />
              Key
            </button>
          )}

          {/* Opacity */}
          <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10, color: "#888", WebkitAppRegion: "no-drag" } as React.CSSProperties}>
            <span>Opacity</span>
            <input type="range" min={0} max={100} value={opacity}
              onChange={e => {
                const v = Number(e.target.value);
                setOpacity(v);
                localStorage.setItem("overlay_opacity", String(v));
              }}
              style={{ width: 54, accentColor: "#60a5fa", cursor: "pointer", WebkitAppRegion: "no-drag" } as React.CSSProperties}
            />
          </label>

          {/* Window buttons — always shown */}
          <div style={{ display: "flex", alignItems: "center", gap: 1, marginLeft: 4, borderLeft: "1px solid rgba(255,255,255,0.1)", paddingLeft: 6, WebkitAppRegion: "no-drag" } as React.CSSProperties}>
            <button onClick={() => window.copilot?.minimize?.()}
              title="Minimize"
              style={{ WebkitAppRegion: "no-drag", background: "none", border: "none", color: "#888", cursor: "pointer", padding: 4, borderRadius: 3, display: "flex", alignItems: "center" } as React.CSSProperties}
              onMouseEnter={e => (e.currentTarget.style.background = "#333")}
              onMouseLeave={e => (e.currentTarget.style.background = "none")}
            ><Minimize2 size={12} /></button>
            <button onClick={() => window.copilot?.maximize?.()}
              title="Maximize"
              style={{ WebkitAppRegion: "no-drag", background: "none", border: "none", color: "#888", cursor: "pointer", padding: 4, borderRadius: 3, display: "flex", alignItems: "center" } as React.CSSProperties}
              onMouseEnter={e => (e.currentTarget.style.background = "#333")}
              onMouseLeave={e => (e.currentTarget.style.background = "none")}
            ><Square size={11} /></button>
            <button onClick={() => window.copilot?.close?.()}
              title="Close"
              style={{ WebkitAppRegion: "no-drag", background: "none", border: "none", color: "#888", cursor: "pointer", padding: 4, borderRadius: 3, display: "flex", alignItems: "center" } as React.CSSProperties}
              onMouseEnter={e => { e.currentTarget.style.background = "#5a1a1a"; e.currentTarget.style.color = "#ff6b6b"; }}
              onMouseLeave={e => { e.currentTarget.style.background = "none"; e.currentTarget.style.color = "#888"; }}
            ><X size={12} /></button>
          </div>
        </div>
      </div>


      {/* ── GROQ API KEY INPUT (Public BYOK build) ── */}
      {IS_PUBLIC_BUILD && showKeyInput && (
        <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 10px", background: "rgba(24,24,24,0.9)", borderBottom: "1px solid rgba(255,255,255,0.08)", flexShrink: 0 }}>
          <input
            type="password"
            value={groqKey}
            onChange={e => {
              const v = e.target.value;
              setGroqKey(v);
              if (v.trim()) localStorage.setItem("groq_api_key", v.trim());
              else localStorage.removeItem("groq_api_key");
            }}
            placeholder="Paste Groq API key (gsk_...)"
            style={{
              WebkitAppRegion: "no-drag",
              flex: 1, background: "#111", color: "#eee", border: "1px solid #444",
              borderRadius: 4, padding: "4px 8px", fontSize: 12, outline: "none",
            } as React.CSSProperties}
          />
          <button
            onClick={() => setShowKeyInput(false)}
            style={{
              WebkitAppRegion: "no-drag",
              background: "#1e3a5f", color: "#93c5fd", border: "1px solid #3b82f6",
              borderRadius: 4, padding: "4px 10px", fontSize: 11, cursor: "pointer",
            } as React.CSSProperties}
          >
            Done
          </button>
        </div>
      )}

      {/* ── QUESTION BOX ── */}
      <div style={{ padding: "8px 10px 4px", flexShrink: 0, background: "transparent" }}>
        <div style={{ fontSize: 10, color: "#aaa", marginBottom: 4, textTransform: "uppercase", letterSpacing: 0.5 }}>
          Question — click to edit, Enter to re-scan
        </div>
        <textarea
          value={question}
          onChange={e => setQuestion(e.target.value)}
          onKeyDown={handleTextKeyDown}
          placeholder="Type or paste question here, or use mic below…"
          rows={2}
          style={{
            WebkitAppRegion: "no-drag",
            width: "100%", boxSizing: "border-box",
            background: `rgba(30, 30, 30, ${alpha * 0.7})`, color: "#fff", border: `1px solid rgba(255,255,255,${Math.max(alpha * 0.25, 0.12)})`,
            borderRadius: 4, padding: "8px 10px", fontSize: 13, resize: "vertical",
            outline: "none", fontFamily: "inherit",
          } as React.CSSProperties}
        />
        <button
          onClick={() => question.trim() && askAI(question)}
          disabled={!question.trim() || streaming || processing}
          style={{
            WebkitAppRegion: "no-drag",
            marginTop: 4, padding: "5px 12px", background: "rgba(30,58,95,0.9)", color: "#93c5fd",
            border: "1px solid #3b82f6", borderRadius: 4, fontSize: 12, cursor: "pointer",
            opacity: (!question.trim() || streaming || processing) ? 0.4 : 1,
            fontWeight: 500, display: "inline-flex", alignItems: "center", gap: 4,
          } as React.CSSProperties}
        >
          ▶ Scan &amp; Answer
        </button>
      </div>

      {/* ── ANSWER ── */}
      <div style={{ flex: 1, overflowY: "auto", padding: "8px 12px", background: "transparent" }}>
        {errorMsg && (
          <div style={{ color: "#fca5a5", fontSize: 12, marginBottom: 8, padding: "6px 10px", background: "rgba(60,20,20,0.8)", border: "1px solid #ef4444", borderRadius: 4 }}>
            ⚠ {errorMsg}
          </div>
        )}
        {(answer || streaming || processing) ? (
          <div style={{ color: "#fff", fontSize: 14, lineHeight: 1.6, whiteSpace: "pre-wrap", textShadow: "0 1px 2px rgba(0,0,0,0.8)" }}>
            {answer}
            {(streaming || processing) && <span style={{ color: "#aaa" }}>▌</span>}
          </div>
        ) : (
          <div style={{ color: "#888", fontSize: 12, textAlign: "center", marginTop: 24, padding: 20, background: `rgba(0,0,0,${alpha * 0.25})`, borderRadius: 8 }}>
            Answer will appear here.<br />
            <span style={{ color: "#666" }}>Type a question above or press Start Listening.</span>
          </div>
        )}
      </div>

      {/* ── FOOTER ── */}
      <div style={{ padding: "10px", background: `rgba(26, 26, 26, ${Math.max(alpha, 0.05)})`, borderTop: `1px solid rgba(255,255,255,${0.06 * Math.max(alpha, 0.2)})`, display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        <span style={{ fontSize: 11, color: "#888", flex: 1, fontWeight: 500 }}>{status}</span>
        <button
          onClick={handleToggle}
          disabled={processing}
          style={{
            WebkitAppRegion: "no-drag",
            padding: "8px 20px",
            background: listening ? "rgba(139,34,34,0.9)" : "rgba(34,139,34,0.9)",
            color: "#fff",
            border: `1px solid ${listening ? "#ef4444" : "#22c55e"}`,
            borderRadius: 4, fontSize: 13, fontWeight: 600, cursor: "pointer",
            display: "flex", alignItems: "center", gap: 6,
            opacity: processing ? 0.5 : 1,
            boxShadow: "0 2px 8px rgba(0,0,0,0.3)"
          } as React.CSSProperties}
        >
          {listening ? <><MicOff size={16} /> Stop</> : <><Mic size={16} /> Start Listening</>}
        </button>
      </div>
    </div>
  );
}
