import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, Loader2, Shield, ShieldOff, Eye, EyeOff, MousePointer, Minimize2 } from "lucide-react";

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
      isPublic?: () => boolean;
    };
  }
}

// IS_PUBLIC_BUILD logic:
// - VITE_PUBLIC_BUILD=true at build time → public (explicit)
// - Plain browser (no window.copilot) → public (BYOK, no secret available)
// - Electron public build (window.copilot.isPublic() = true) → public
// - Electron private build (window.copilot exists, isPublic() = false) → private
const IS_PUBLIC_BUILD =
  import.meta.env.VITE_PUBLIC_BUILD === "true" ||
  (typeof window !== "undefined" && (
    !window.copilot ||
    (typeof window.copilot.isPublic === "function" && window.copilot.isPublic())
  ));
const APP_SECRET = import.meta.env.VITE_APP_SECRET || "";

export function InterviewOverlay() {
  const [listening, setListening] = useState(false);
  const [supported, setSupported] = useState(true);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [processing, setProcessing] = useState(false); // Transcribing status
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [opacity, setOpacity] = useState(92);
  const [online, setOnline] = useState(true);
  const [ready, setReady] = useState(false);
  const [cacheHit, setCacheHit] = useState(false);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [isElectron, setIsElectron] = useState(false);
  const [stealth, setStealth] = useState(true);
  const [clickThrough, setClickThrough] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [customKey, setCustomKey] = useState("");
  // Private build — BYOK setup
  const [privateKey, setPrivateKey] = useState("");
  const [privateKeyValidated, setPrivateKeyValidated] = useState(false);
  const [validatingKey, setValidatingKey] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const abortRef = useRef<AbortController | null>(null);
  const listeningRef = useRef(false);

  useEffect(() => {
    listeningRef.current = listening;
  }, [listening]);

  useEffect(() => {
    const k = localStorage.getItem("groq_api_key");
    if (k) setCustomKey(k);
    // Private build: load saved key from localStorage
    if (!IS_PUBLIC_BUILD) {
      const pk = localStorage.getItem("private_groq_key");
      if (pk) {
        setPrivateKey(pk);
        setPrivateKeyValidated(true);
      }
    }
  }, []);

  const getHeaders = () => {
    const h: Record<string, string> = {};
    if (IS_PUBLIC_BUILD) {
      if (customKey) h["X-Groq-Key"] = customKey;
    } else {
      // Private build now uses the user's own Groq key
      if (privateKey) h["X-Groq-Key"] = privateKey;
      h["X-App-Secret"] = APP_SECRET;
    }
    return h;
  };

  useEffect(() => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setSupported(false);
    }
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !window.copilot?.onStealthChange) return;
    setIsElectron(true);
    const unsub1 = window.copilot.onStealthChange((v) => setStealth(v));
    const unsub2 = window.copilot.onClickThroughChange?.((v) => setClickThrough(v));
    return () => { unsub1?.(); unsub2?.(); };
  }, []);

  const offlineAnswer = useCallback((q: string) => {
    const ql = q.toLowerCase();
    const canned: { match: RegExp; bullets: string[] }[] = [
      {
        match: /tell.*about.*yourself|introduce.*yourself/,
        bullets: [
          "I'm a developer focused on building practical, user-first products.",
          "Strong in JavaScript, React, and modern web stacks.",
          "I enjoy solving real problems and shipping fast.",
          "Always learning — currently exploring AI-driven tools.",
        ],
      },
      {
        match: /strength/,
        bullets: [
          "I'm a fast learner and adapt quickly to new tech.",
          "I focus on clean, maintainable code.",
          "Strong communicator — I keep teams aligned.",
        ],
      },
      {
        match: /weakness/,
        bullets: [
          "I sometimes over-focus on details early on.",
          "I'm fixing this by timeboxing tasks.",
          "It's made me ship faster without losing quality.",
        ],
      },
      {
        match: /why.*(company|us|join)/,
        bullets: [
          "Your product solves a real problem I care about.",
          "The team's engineering culture stands out.",
          "I want to grow where impact and learning are high.",
        ],
      },
      {
        match: /android.*(apple|ios)|ios.*android|difference.*android/,
        bullets: [
          "Android is open-source (Google); iOS is closed (Apple).",
          "Android runs on many brands; iOS only on iPhones.",
          "Android allows deep customization; iOS is more locked-down.",
          "iOS gets faster updates; Android updates depend on OEMs.",
          "Both have strong app ecosystems via Play Store and App Store.",
        ],
      },
    ];
    const hit = canned.find((c) => c.match.test(ql));
    const bullets = hit?.bullets ?? [
      "Offline mode — no internet detected.",
      "Reconnect for a tailored AI answer.",
      "Tip: stay calm, structure your reply in 3 points.",
    ];
    return bullets.map((b) => `• ${b}`).join("\n");
  }, []);

  const askAI = useCallback(
    async (q: string) => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;

      setQuestion(q);
      setAnswer("");
      setStreaming(true);
      setReady(false);
      setErrorMsg(null);
      setCacheHit(false);
      setLatencyMs(null);
      const t0 = performance.now();

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setAnswer(offlineAnswer(q));
        setStreaming(false);
        setReady(true);
        setErrorMsg("Offline — showing cached answer.");
        return;
      }

      if (IS_PUBLIC_BUILD && !customKey) {
        setAnswer("Please enter your Groq API key in Settings (⚙️) to use the public build.");
        setStreaming(false);
        setReady(true);
        setErrorMsg("API key required.");
        return;
      }

      try {
        const res = await fetch("/api/answer", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...getHeaders() },
          body: JSON.stringify({ question: q }),
          signal: ctrl.signal,
        });
        if (res.status === 429) {
          setAnswer(offlineAnswer(q));
          setReady(true);
          setErrorMsg("Rate limited (30/min). Cached answer shown.");
          return;
        }
        if (!res.ok || !res.body) throw new Error(await res.text());
        setCacheHit(res.headers.get("x-cache") === "HIT");
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let acc = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          acc += decoder.decode(value, { stream: true });
          setAnswer(acc);
        }
        setReady(true);
        setLatencyMs(Math.round(performance.now() - t0));
      } catch (e: any) {
        if (e?.name === "AbortError") return;
        console.error("[copilot] askAI failed", e);
        setAnswer(offlineAnswer(q));
        setReady(true);
        setErrorMsg("Network error — showing cached answer.");
      } finally {
        if (abortRef.current === ctrl) setStreaming(false);
      }
    },
    [offlineAnswer, customKey],
  );

  const transcribeInterim = async (audioBlob: Blob) => {
    if (IS_PUBLIC_BUILD && !customKey) return;
    try {
      const formData = new FormData();
      formData.append("audio", audioBlob, "recording.webm");

      const response = await fetch("/api/transcribe", {
        method: "POST",
        headers: getHeaders(),
        body: formData,
      });

      if (response.ok) {
        const data = await response.json();
        if (data.text && data.text.trim() !== "") {
          setQuestion(data.text);
        }
      }
    } catch (err) {
      // Ignore interim transcription errors
    }
  };

  const transcribeAudio = async (audioBlob: Blob) => {
    if (IS_PUBLIC_BUILD && !customKey) {
      setErrorMsg("Please enter your Groq API key in Settings (⚙️).");
      return;
    }
    try {
      setProcessing(true);
      const formData = new FormData();
      formData.append("audio", audioBlob, "recording.webm");

      const response = await fetch("/api/transcribe", {
        method: "POST",
        headers: getHeaders(),
        body: formData,
      });

      if (!response.ok) {
        throw new Error(await response.text());
      }

      const data = await response.json();
      const transcribedText = data.text;
      
      if (!transcribedText || transcribedText.trim() === "") {
        setProcessing(false);
        setErrorMsg("Could not hear any speech. Try again.");
        return;
      }

      setProcessing(false);
      setQuestion(transcribedText);
      askAI(transcribedText);
    } catch (err) {
      console.error("Transcription error:", err);
      setProcessing(false);
      setErrorMsg("Failed to transcribe audio.");
    }
  };

  const toBullets = (raw: string) => {
    if (!raw) return raw;
    const trimmed = raw.trim();
    if (trimmed.split("\n").some((l) => l.trim().startsWith("•"))) return trimmed;
    const parts = trimmed
      .replace(/\s+/g, " ")
      .split(/(?<=[.!?])\s+(?=[A-Z0-9])/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 5);
    return parts.map((p) => `• ${p}`).join("\n");
  };

  const start = useCallback(async () => {
    abortRef.current?.abort();
    setQuestion("");
    setAnswer("");
    setReady(false);
    setErrorMsg(null);
    setProcessing(false);
    audioChunksRef.current = [];

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
          if (listeningRef.current) {
            const currentChunks = [...audioChunksRef.current];
            const audioBlob = new Blob(currentChunks, { type: "audio/webm" });
            transcribeInterim(audioBlob);
          }
        }
      };

      mediaRecorder.onstop = () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        transcribeAudio(audioBlob);
        stream.getTracks().forEach((track) => track.stop());
      };

      // Emit data every 2.5 seconds to simulate live transcription
      mediaRecorder.start(2500);
      setListening(true);
    } catch (err) {
      console.error("Microphone error:", err);
      setListening(false);
      setErrorMsg("Microphone permission denied or unavailable.");
    }
  }, [askAI]);

  const stop = useCallback(() => {
    if (mediaRecorderRef.current && listening) {
      mediaRecorderRef.current.stop();
      setListening(false);
    }
  }, [listening]);

  const toggleRecording = () => {
    if (listening) {
      stop();
    } else {
      start();
    }
  };

  useEffect(
    () => () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
        mediaRecorderRef.current.stop();
      }
      abortRef.current?.abort();
    },
    [],
  );

  // ── Private build: show key-setup screen until the user validates their key ──
  const validatePrivateKey = async () => {
    const trimmed = privateKey.trim();
    if (!trimmed) {
      setKeyError("Please enter your Groq API key.");
      return;
    }
    if (!trimmed.startsWith("gsk_")) {
      setKeyError("❌ Invalid format. Groq API keys start with 'gsk_'.");
      return;
    }
    setValidatingKey(true);
    setKeyError(null);
    try {
      const res = await fetch("/api/answer", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Groq-Key": trimmed },
        body: JSON.stringify({ question: "Say OK" }),
      });
      if (res.ok || res.status === 429) {
        localStorage.setItem("private_groq_key", trimmed);
        setPrivateKeyValidated(true);
      } else if (res.status === 401) {
        setKeyError("❌ Invalid API key. Please double-check and try again.");
      } else {
        setKeyError("❌ Could not validate. Check your internet and try again.");
      }
    } catch {
      setKeyError("❌ Network error. Make sure you are connected.");
    } finally {
      setValidatingKey(false);
    }
  };

  if (!IS_PUBLIC_BUILD && !privateKeyValidated) {
    return (
      <div className="fixed inset-0 flex items-center justify-center p-6 bg-black/60">
        <div
          className="utility-panel pointer-events-auto w-full max-w-sm rounded-xl overflow-hidden"
          style={{ opacity: opacity / 100 }}
        >
          {/* Header */}
          <div className="px-6 py-4 border-b border-white/[0.08] bg-[#1a1a1a] text-center">
            <div className="text-2xl mb-1">🔑</div>
            <div className="text-sm font-semibold text-[#eee]">Interview Copilot Setup</div>
            <div className="text-[11px] text-[#666] mt-1">Enter your Groq API key to continue</div>
          </div>

          {/* Body */}
          <div className="px-6 py-5 bg-[#181818] space-y-4">
            <div>
              <label className="block text-[11px] text-[#aaa] mb-1.5 font-medium uppercase tracking-wide">
                Groq API Key
              </label>
              <input
                type="password"
                placeholder="gsk_..."
                value={privateKey}
                autoFocus
                onChange={(e) => { setPrivateKey(e.target.value); setKeyError(null); }}
                onKeyDown={(e) => e.key === "Enter" && !validatingKey && validatePrivateKey()}
                className="w-full bg-[#111] border border-[#333] rounded-lg px-3 py-2 text-sm text-[#eee] focus:outline-none focus:border-[#555] placeholder-[#444]"
              />
              <div className="text-[10px] text-[#555] mt-1.5">
                Get a free key at{" "}
                <span className="text-[#60a5fa]">console.groq.com</span>. Stored only on this device.
              </div>
            </div>

            {keyError && (
              <div className="text-xs text-[#ff8a8a] bg-[#3a1f1f] border border-[#5a2f2f] rounded-lg px-3 py-2">
                {keyError}
              </div>
            )}

            <button
              onClick={validatePrivateKey}
              disabled={validatingKey || !privateKey.trim()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold border transition disabled:opacity-40 disabled:cursor-not-allowed bg-[#1a3a2a] text-[#4ade80] border-[#2d5a3d] hover:bg-[#1f4433]"
            >
              {validatingKey ? (
                <><Loader2 className="h-4 w-4 animate-spin" /> Validating key...</>
              ) : (
                "✓ Continue"
              )}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 flex items-start justify-center p-3 sm:p-6 pointer-events-none">
      <div
        className="utility-panel pointer-events-auto w-full max-w-2xl rounded-lg overflow-hidden flex flex-col"
        style={{ opacity: opacity / 100, maxHeight: "calc(100dvh - 1.5rem)" }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-white/[0.08] select-none bg-[#1a1a1a]"
          style={{ WebkitAppRegion: "drag" } as React.CSSProperties}
        >
          <div className="flex items-center gap-3">
            <div
              className={`h-2 w-2 rounded-full ${listening ? "bg-[#e74c3c]" : "bg-[#666]"}`}
            />
            <span className="text-xs font-medium text-[#aaa] uppercase tracking-wide">
              {listening ? "Recording" : "Stopped"}
            </span>
            <span className="text-[10px] text-[#666] font-medium">
              {online ? "Online" : "Offline"} {IS_PUBLIC_BUILD && "(BYOK Mode)"}
            </span>
          </div>
          <div
            className="flex items-center gap-1.5"
            style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
          >
            {IS_PUBLIC_BUILD && (
              <button
                onClick={() => setShowSettings(!showSettings)}
                title="Settings"
                className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-medium border transition ${
                  showSettings ? "bg-[#333] text-[#fff] border-[#555]" : "bg-[#2a2a2a] text-[#888] border-[#3a3a3a] hover:bg-[#333]"
                }`}
              >
                ⚙️
              </button>
            )}

            {isElectron && (
              <>
                {/* Stealth toggle */}
                <button
                  onClick={() => window.copilot?.toggleStealth?.()}
                  title={stealth ? "Stealth ON (hidden from recording)" : "Stealth OFF (visible in recording)"}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-medium border transition ${
                    stealth
                      ? "bg-[#1a3a2a] text-[#4ade80] border-[#2d5a3d] hover:bg-[#1f4433]"
                      : "bg-[#3a1f1f] text-[#ff8a8a] border-[#5a2f2f] hover:bg-[#4a2a2a]"
                  }`}
                >
                  {stealth ? <ShieldOff className="h-3 w-3" /> : <Shield className="h-3 w-3" />}
                  {stealth ? "Hidden" : "Visible"}
                </button>

                {/* Click-through toggle */}
                <button
                  onClick={() => window.copilot?.toggleClickThrough?.()}
                  title={clickThrough ? "Click-through ON (clicks pass through)" : "Click-through OFF (normal)"}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-medium border transition ${
                    clickThrough
                      ? "bg-[#1a2a3a] text-[#60a5fa] border-[#2d3d5a] hover:bg-[#1f3344]"
                      : "bg-[#2a2a2a] text-[#888] border-[#3a3a3a] hover:bg-[#333]"
                  }`}
                >
                  <MousePointer className="h-3 w-3" />
                  {clickThrough ? "Ghost" : "Solid"}
                </button>
              </>
            )}
            <label className="flex items-center gap-2 text-[11px] text-[#888] ml-2 mr-[140px]">
              <span className="hidden sm:inline">Opacity</span>
              <input
                type="range"
                min="20"
                max="100"
                value={opacity}
                onChange={(e) => setOpacity(Number(e.target.value))}
                className="w-16 accent-[#60a5fa]"
              />
            </label>
          </div>
        </div>

        {/* Settings Panel */}
        {showSettings && (
          <div className="px-4 py-3 bg-[#222] border-b border-white/[0.08]">
            <div className="text-[11px] text-[#aaa] mb-2 font-medium">Bring Your Own Key (BYOK)</div>
            <input
              type="password"
              placeholder="gsk_..."
              value={customKey}
              onChange={(e) => {
                setCustomKey(e.target.value);
                localStorage.setItem("groq_api_key", e.target.value);
              }}
              className="w-full bg-[#111] border border-[#333] rounded px-3 py-1.5 text-sm text-[#eee] focus:outline-none focus:border-[#555]"
            />
            <div className="text-[10px] text-[#666] mt-1.5">
              Your API key is stored locally in your browser and is only sent to Groq. It never reaches our servers.
            </div>
          </div>
        )}

        {/* Transcript */}
        <div className="px-4 py-3 border-b border-white/[0.06] bg-[#1e1e1e]">
          <div className="text-[10px] uppercase tracking-wider text-[#777] mb-1.5 font-medium">
            Input
          </div>
          <div className="text-sm min-h-[1.5rem] text-[#ccc] leading-relaxed">
            {question && <span>{question}</span>}
            {processing && (
              <>
                {" "}
                <span className="text-[#777] italic inline-flex items-center gap-1">
                  <Loader2 className="h-3 w-3 animate-spin" /> Transcribing audio...
                </span>
              </>
            )}
            {!question && !processing && (
              <span className="text-[#555]">
                {listening ? "Recording... speak now, then press Stop." : "Press Start to record your question."}
              </span>
            )}
          </div>
        </div>

        {/* Answer */}
        <div className="flex-1 overflow-y-auto scrollbar-thin px-4 py-4 min-h-[180px] bg-[#181818]">
          {!question && !answer && (
            <div className="text-center text-[#555] text-sm py-10">
              Answer will appear here.
            </div>
          )}
          {(answer || streaming) && (
            <div className="rounded-md bg-[#222] border border-white/[0.06] p-4 text-[14px] leading-[1.6] whitespace-pre-wrap text-[#ddd]">
              {answer ? (
                toBullets(answer)
              ) : (
                <span className="inline-flex items-center gap-2 text-[#888]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading...
                </span>
              )}
              {streaming && answer && (
                <span className="inline-block w-1 h-4 bg-[#888] align-middle ml-1" />
              )}
              {ready && !streaming && answer && (
                <div className="mt-3 pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#777] font-medium">
                    Ready
                  </span>
                  <span className="text-[10px] text-[#666] uppercase tracking-wider">
                    {cacheHit && <span className="mr-2">Cached</span>}
                    {latencyMs !== null && <span>{latencyMs}ms</span>}
                  </span>
                </div>
              )}
            </div>
          )}
          {errorMsg && (
            <div className="mt-3 text-xs text-[#ff8a8a] bg-[#3a1f1f] border border-[#5a2f2f] rounded-md px-3 py-2">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className="border-t border-white/[0.08] px-4 py-3 flex items-center justify-between gap-3 bg-[#1a1a1a]"
          style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
        >
          <div className="text-[11px] text-[#666] leading-snug">
            {supported ? (
              <>Start to record. Stop to get answer.</>
            ) : (
              <>Speech recognition not supported. Use Chrome.</>
            )}
            {isElectron && (
              <div className="mt-0.5 text-[#555]">
                Use header buttons or: Ctrl+Alt+S · H · I
              </div>
            )}
          </div>
          <button
            disabled={!supported}
            onClick={listening ? stop : start}
            className={`inline-flex items-center gap-2 rounded px-3 py-1.5 text-[13px] font-medium border transition disabled:opacity-40 disabled:cursor-not-allowed ${
              listening
                ? "bg-[#c0392b] hover:bg-[#e74c3c] text-white border-[#a93226]"
                : "bg-[#333] hover:bg-[#444] text-[#ddd] border-[#444]"
            }`}
          >
            {listening ? (
              <>
                <MicOff className="h-3.5 w-3.5" /> Stop
              </>
            ) : (
              <>
                <Mic className="h-3.5 w-3.5" /> Start
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
