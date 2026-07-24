import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, Shield, ShieldOff, MousePointer, Square, X, Minimize2 } from "lucide-react";
import { InterviewDomain, searchPreloadedKnowledge } from "../lib/domainKnowledge";

type SR = any;

declare global {
  interface Window {
    SpeechRecognition?: any;
    webkitSpeechRecognition?: any;
    copilot?: {
      onStealthChange?: (cb: (v: boolean) => void) => () => void;
      onClickThroughChange?: (cb: (v: boolean) => void) => () => void;
      toggleStealth?: () => Promise<boolean>;
      toggleHide?: () => Promise<void>;
      toggleClickThrough?: () => Promise<boolean>;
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
  const [clickThrough, setClickThrough] = useState(false);
  const [domain, setDomain] = useState<InterviewDomain>("cybersecurity");
  const [systemAudio, setSystemAudio] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const abortRef = useRef<AbortController | null>(null);
  const listeningRef = useRef(false);
  const isDraggingRef = useRef(false);
  const dragStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  useEffect(() => { listeningRef.current = listening; }, [listening]);

  useEffect(() => {
    const k = localStorage.getItem("groq_api_key");
    const savedDomain = localStorage.getItem("interview_domain") as InterviewDomain;
    if (savedDomain) setDomain(savedDomain);
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined" && window.copilot != null) {
      setIsElectron(true);
    }
    if (!window.copilot?.onStealthChange) return;
    const u1 = window.copilot.onStealthChange((v) => setStealth(v));
    const u2 = window.copilot.onClickThroughChange?.((v) => setClickThrough(v));
    return () => { u1?.(); u2?.(); };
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
      const k = localStorage.getItem("groq_api_key");
      if (k) h["X-Groq-Key"] = k;
    } else {
      if (APP_SECRET) h["X-App-Secret"] = APP_SECRET;
    }
    return h;
  };

  // Header drag
  const handleHeaderMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    isDraggingRef.current = true;
    dragStartRef.current = { x: e.screenX, y: e.screenY };
    const onMove = (me: MouseEvent) => {
      if (!isDraggingRef.current) return;
      const dx = me.screenX - dragStartRef.current.x;
      const dy = me.screenY - dragStartRef.current.y;
      dragStartRef.current = { x: me.screenX, y: me.screenY };
      window.copilot?.moveWindow?.(dx, dy);
    };
    const onUp = () => {
      isDraggingRef.current = false;
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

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
      if (!res.ok) { setErrorMsg(`Error ${res.status}`); setStreaming(false); return; }
      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let full = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const text = decoder.decode(value, { stream: true });
        for (const line of text.split("\n")) {
          if (line.startsWith("data: ")) {
            const d = line.slice(6).trim();
            if (d === "[DONE]") break;
            try { full += JSON.parse(d).text ?? ""; setAnswer(full); } catch {}
          }
        }
      }
    } catch (err: any) {
      if (err.name !== "AbortError") setErrorMsg(err.message);
    } finally {
      setStreaming(false);
    }
  }, [domain]);

  const startRecording = async () => {
    try {
      let stream: MediaStream;
      if (systemAudio) {
        try {
          const display = await (navigator.mediaDevices as any).getDisplayMedia({ audio: true, video: true });
          const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
          const ctx = new AudioContext();
          const dest = ctx.createMediaStreamDestination();
          ctx.createMediaStreamSource(display).connect(dest);
          ctx.createMediaStreamSource(mic).connect(dest);
          stream = dest.stream;
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        }
      } else {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
      audioChunksRef.current = [];
      const mr = new MediaRecorder(stream, { mimeType: "audio/webm" });
      mediaRecorderRef.current = mr;
      mr.ondataavailable = (e) => { if (e.data.size > 0) audioChunksRef.current.push(e.data); };
      mr.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        await transcribeAudio(blob);
      };
      mr.start();
      setListening(true);
    } catch (err: any) {
      setErrorMsg("Mic error: " + err.message);
    }
  };

  const stopRecording = () => {
    mediaRecorderRef.current?.stop();
    setListening(false);
  };

  const transcribeAudio = async (blob: Blob) => {
    setProcessing(true);
    setErrorMsg(null);
    try {
      const fd = new FormData();
      fd.append("audio", blob, "audio.webm");
      fd.append("domain", domain);
      const res = await fetch("/api/transcribe", { method: "POST", headers: getHeaders(), body: fd });
      if (!res.ok) { setErrorMsg(`Transcribe error ${res.status}`); return; }
      const data = await res.json();
      const text = data.text?.trim() ?? "";
      if (text) { setQuestion(text); await askAI(text); }
      else setErrorMsg("No speech detected.");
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

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: `rgba(20, 20, 20, ${opacity / 100})`, // Fades the background, keeps text opaque
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        fontFamily: "system-ui, -apple-system, sans-serif",
      }}
    >
      {/* ── HEADER ── */}
      <div
        onMouseDown={handleHeaderMouseDown}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          padding: "6px 10px",
          background: `rgba(30, 30, 30, ${Math.max(opacity / 100, 0.3)})`, // Header stays slightly more visible
          borderBottom: "1px solid rgba(255,255,255,0.08)",
          cursor: "move",
          userSelect: "none",
          WebkitAppRegion: "drag",
          flexShrink: 0,
        } as React.CSSProperties}
      >
        {/* Status dot */}
        <div style={{
          width: 8, height: 8, borderRadius: "50%",
          background: listening ? "#e74c3c" : "#555",
          flexShrink: 0,
          animation: listening ? "pulse 1s infinite" : "none",
        }} />

        {/* Title */}
        <span style={{ fontSize: 11, fontWeight: 600, color: "#ddd", letterSpacing: 1, textTransform: "uppercase", WebkitAppRegion: "drag" } as React.CSSProperties}>
          Interview Copilot
        </span>

        <span style={{ fontSize: 10, color: online ? "#4ade80" : "#f87171", WebkitAppRegion: "drag" } as React.CSSProperties}>
          {online ? "● Online" : "○ Offline"}
        </span>

        <div style={{ flex: 1 }} />

        {/* Controls — no-drag zone */}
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

          {/* Click-through toggle */}
          {isElectron && (
            <button
              onClick={() => window.copilot?.toggleClickThrough?.()}
              title="Toggle click-through"
              style={{
                WebkitAppRegion: "no-drag",
                background: clickThrough ? "#1a2a3a" : "#2a2a2a",
                color: clickThrough ? "#60a5fa" : "#888",
                border: "1px solid #3a3a3a",
                borderRadius: 4, padding: "2px 6px", fontSize: 10, cursor: "pointer", display: "flex", alignItems: "center", gap: 3,
              }}
            >
              <MousePointer size={10} />
              {clickThrough ? "Ghost" : "Solid"}
            </button>
          )}

          {/* Opacity */}
          <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10, color: "#666", WebkitAppRegion: "no-drag" } as React.CSSProperties}>
            <span>Opacity</span>
            <input type="range" min={0} max={100} value={opacity}
              onChange={e => setOpacity(Number(e.target.value))}
              style={{ width: 50, accentColor: "#60a5fa" }}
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

      {/* ── DOMAIN SELECTOR ── */}
      <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "5px 10px", background: `rgba(24, 24, 24, ${opacity / 100})`, borderBottom: "1px solid rgba(255,255,255,0.06)", flexShrink: 0 }}>
        <span style={{ fontSize: 10, color: "#999", fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.5 }}>Role:</span>
        {([
          { id: "cybersecurity", label: "🛡️ Cyber", activeColor: "rgba(30,58,138,0.8)", activeBorder: "#3b82f6", activeText: "#93c5fd" },
          { id: "ai", label: "🤖 AI & ML", activeColor: "rgba(88,28,135,0.8)", activeBorder: "#a855f7", activeText: "#e9d5ff" },
          { id: "fullstack", label: "💻 Full Stack", activeColor: "rgba(6,95,70,0.8)", activeBorder: "#10b981", activeText: "#a7f3d0" },
        ] as const).map(({ id, label, activeColor, activeBorder, activeText }) => (
          <button key={id} onClick={() => changeDomain(id as InterviewDomain)}
            style={{
              WebkitAppRegion: "no-drag",
              background: domain === id ? activeColor : "rgba(34,34,34,0.7)",
              color: domain === id ? activeText : "#ccc",
              border: `1px solid ${domain === id ? activeBorder : "#444"}`,
              borderRadius: 4, padding: "3px 10px", fontSize: 11, cursor: "pointer", fontWeight: 500,
            } as React.CSSProperties}
          >{label}</button>
        ))}
        <div style={{ flex: 1 }} />
        <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "#ccc", cursor: "pointer", WebkitAppRegion: "no-drag" } as React.CSSProperties}>
          <input type="checkbox" checked={systemAudio} onChange={e => setSystemAudio(e.target.checked)} style={{ accentColor: "#60a5fa" }} />
          Speaker Audio
        </label>
      </div>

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
            background: "rgba(30, 30, 30, 0.7)", color: "#fff", border: "1px solid #444",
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
          <div style={{ color: "#888", fontSize: 12, textAlign: "center", marginTop: 24, padding: 20, background: "rgba(0,0,0,0.2)", borderRadius: 8 }}>
            Answer will appear here.<br />
            <span style={{ color: "#666" }}>Type a question above or press Start Listening.</span>
          </div>
        )}
      </div>

      {/* ── FOOTER ── */}
      <div style={{ padding: "10px", background: `rgba(26, 26, 26, ${Math.max(opacity / 100, 0.4)})`, borderTop: "1px solid rgba(255,255,255,0.06)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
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
