// src/components/TeacherControlPanel.jsx
import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "../firebase";
import { appStyles as styles, colors, spacing, typography } from "../styles/appStyles";

const DEFAULT_SETTINGS = {
  tone: "friendly",
  strictness: "medium",
  teachingStyle: "step-by-step",
  simplicity: "middle-school",
  blockedTopics: [],
  customRules: []
};

export default function TeacherControlPanel() {
  const { classId } = useParams();
  const activeClassId = classId || "period1_science";
  const storageKey = `eduai_control_history_${activeClassId}`;

  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [showConfig, setShowConfig] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });

  const scrollRef = useRef(null);

  // Live Firestore listener for this class's active settings
  useEffect(() => {
    if (!activeClassId) return;
    const ref = doc(db, "classes", activeClassId);

    const unsubscribe = onSnapshot(
      ref,
      (snap) => {
        if (snap.exists() && snap.data()?.settings) {
          const s = snap.data().settings;
          setSettings({
            ...DEFAULT_SETTINGS,
            ...s,
            blockedTopics: Array.isArray(s.blockedTopics) ? s.blockedTopics : [],
            customRules: Array.isArray(s.customRules) ? s.customRules : []
          });
        } else {
          setSettings(DEFAULT_SETTINGS);
        }
      },
      (err) => {
        console.error("Failed to load class settings:", err);
      }
    );

    return () => unsubscribe();
  }, [activeClassId]);

  // Reload chat history when switching classes
  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setMessages(parsed);
          return;
        }
      }
    } catch {
      // ignore storage errors
    }
    setMessages([]);
  }, [storageKey]);

  // Persist chat history per class
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(messages));
    } catch {
      // ignore storage errors
    }
  }, [messages, storageKey]);

  // Auto-scroll to newest card
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, sending]);

  async function sendCommand() {
    const clean = input.trim();
    if (!clean || sending) return;

    const teacherCard = {
      id: `msg-${Date.now()}-t`,
      role: "teacher",
      text: clean
    };

    setMessages((prev) => [...prev, teacherCard]);
    setInput("");
    setSending(true);

    try {
      const res = await fetch("https://eduai-api-iifp.onrender.com/teacher/command", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          command: clean,
          message: clean,
          classId: activeClassId
        })
      });

      const data = await res.json();

      if (data?.settings && typeof data.settings === "object") {
        setSettings((prev) => ({
          ...prev,
          ...data.settings,
          blockedTopics: Array.isArray(data.settings.blockedTopics)
            ? data.settings.blockedTopics
            : prev.blockedTopics,
          customRules: Array.isArray(data.settings.customRules)
            ? data.settings.customRules
            : prev.customRules
        }));
      }

      const replyText =
        data?.reply ||
        data?.response ||
        data?.message ||
        "✓ Classroom Updated";

      setMessages((prev) => [
        ...prev,
        {
          id: `msg-${Date.now()}-a`,
          role: "assistant",
          text: replyText
        }
      ]);
    } catch (err) {
      console.error("Teacher command error:", err);
      setMessages((prev) => [
        ...prev,
        {
          id: `msg-${Date.now()}-err`,
          role: "assistant",
          text: "Could not reach the EDUAI command engine right now. Please try again in a moment."
        }
      ]);
    } finally {
      setSending(false);
    }
  }

  return (
    <div style={styles.workspaceInner}>
      <style>{`
        @keyframes eduaiDotBounce {
          0%, 80%, 100% {
            transform: translateY(0);
            opacity: 0.35;
          }
          40% {
            transform: translateY(-4px);
            opacity: 1;
          }
        }
        .eduai-thinking-dot {
          display: inline-block;
          width: 6px;
          height: 6px;
          border-radius: 9999px;
          background-color: currentColor;
          animation: eduaiDotBounce 1.2s infinite ease-in-out;
        }
        .eduai-thinking-dot:nth-child(2) { animation-delay: 0.15s; }
        .eduai-thinking-dot:nth-child(3) { animation-delay: 0.3s; }
      `}</style>

      {/* Header */}
      <div style={{ marginBottom: "20px", flexShrink: 0 }}>
        <h1
          style={{
            margin: 0,
            fontSize: "24px",
            fontWeight: 600,
            color: colors.textPrimary,
            letterSpacing: "-0.015em"
          }}
        >
          AI Controls
        </h1>
        <p
          style={{
            margin: "6px 0 0",
            fontSize: typography.bodySm || "14px",
            color: colors.textSecondary
          }}
        >
          How would you like your class AI to behave today?
        </p>
      </div>

      {/* Chat Cards Area */}
      <div
        ref={scrollRef}
        style={{
          flex: 1,
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: "12px",
          paddingBottom: "20px"
        }}
      >
        {messages.map((msg) => (
          <div
            key={msg.id}
            style={{
              backgroundColor: colors.bgElevated || "#1a1a1a",
              border: `1px solid ${colors.borderSubtle || "#2c2c2c"}`,
              borderRadius: spacing.radiusMd || "10px",
              padding: "14px 18px"
            }}
          >
            <div
              style={{
                fontSize: "11px",
                fontWeight: 600,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
                color: colors.textMuted || "#888888",
                marginBottom: "8px"
              }}
            >
              {msg.role === "teacher" ? "TEACHER" : "EDUAI"}
            </div>
            <div
              style={{
                fontSize: "14.5px",
                lineHeight: 1.55,
                color: colors.textPrimary || "#ffffff",
                whiteSpace: "pre-line"
              }}
            >
              {msg.text}
            </div>
          </div>
        ))}

        {sending && (
          <div
            style={{
              backgroundColor: colors.bgElevated || "#1a1a1a",
              border: `1px solid ${colors.borderSubtle || "#2c2c2c"}`,
              borderRadius: spacing.radiusMd || "10px",
              padding: "14px 18px"
            }}
          >
            <div
              style={{
                fontSize: "11px",
                fontWeight: 600,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
                color: colors.textMuted || "#888888",
                marginBottom: "8px"
              }}
            >
              EDUAI
            </div>
            <div
              aria-live="polite"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                color: colors.textSecondary,
                fontSize: "14px"
              }}
            >
              <span>Updating</span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                <span className="eduai-thinking-dot" />
                <span className="eduai-thinking-dot" />
                <span className="eduai-thinking-dot" />
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Input Bar */}
      <div
        style={{
          ...styles.composerBox,
          flexShrink: 0,
          marginBottom: "12px"
        }}
      >
        <input
          style={styles.inputField}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              sendCommand();
            }
          }}
          placeholder="Describe how you'd like your class AI to behave..."
          disabled={sending}
        />
        <button
          type="button"
          onClick={sendCommand}
          disabled={sending || !input.trim()}
          aria-label="Send command"
          style={{
            width: "34px",
            height: "34px",
            borderRadius: "9999px",
            border: "none",
            backgroundColor: "#ffffff",
            color: "#111111",
            fontSize: "16px",
            fontWeight: 700,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            opacity: sending ? 0.5 : 1,
            cursor: sending || !input.trim() ? "not-allowed" : "pointer"
          }}
        >
          ↑
        </button>
      </div>

      {/* Show/Hide Current AI Configuration Toggle */}
      <div style={{ flexShrink: 0 }}>
        <button
          type="button"
          onClick={() => setShowConfig((prev) => !prev)}
          style={{
            backgroundColor: colors.bgElevated || "#1a1a1a",
            border: `1px solid ${colors.borderSubtle || "#2c2c2c"}`,
            borderRadius: spacing.radiusSm || "6px",
            color: colors.textPrimary || "#ffffff",
            fontSize: "13px",
            padding: "8px 14px",
            cursor: "pointer"
          }}
        >
          {showConfig ? "Hide Current AI Configuration" : "Show Current AI Configuration"}
        </button>

        {showConfig && (
          <div
            style={{
              marginTop: "12px",
              backgroundColor: colors.bgElevated || "#1a1a1a",
              border: `1px solid ${colors.borderSubtle || "#2c2c2c"}`,
              borderRadius: spacing.radiusMd || "10px",
              padding: "18px 20px"
            }}
          >
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(4, minmax(120px, 1fr))",
                gap: "16px",
                marginBottom: "18px"
              }}
            >
              <div>
                <div style={{ fontSize: "12px", color: colors.textMuted, marginBottom: "6px" }}>
                  Tone
                </div>
                <div style={{ fontSize: "14.5px", fontWeight: 600, color: colors.textPrimary }}>
                  {settings.tone}
                </div>
              </div>

              <div>
                <div style={{ fontSize: "12px", color: colors.textMuted, marginBottom: "6px" }}>
                  Strictness
                </div>
                <div style={{ fontSize: "14.5px", fontWeight: 600, color: colors.textPrimary }}>
                  {settings.strictness}
                </div>
              </div>

              <div>
                <div style={{ fontSize: "12px", color: colors.textMuted, marginBottom: "6px" }}>
                  Style
                </div>
                <div style={{ fontSize: "14.5px", fontWeight: 600, color: colors.textPrimary }}>
                  {settings.teachingStyle}
                </div>
              </div>

              <div>
                <div style={{ fontSize: "12px", color: colors.textMuted, marginBottom: "6px" }}>
                  Reading Level
                </div>
                <div style={{ fontSize: "14.5px", fontWeight: 600, color: colors.textPrimary }}>
                  {settings.simplicity}
                </div>
              </div>
            </div>

            <div>
              <div style={{ fontSize: "12px", color: colors.textMuted, marginBottom: "8px" }}>
                Blocked Topics
              </div>
              {settings.blockedTopics.length === 0 ? (
                <div style={{ fontSize: "13.5px", color: colors.textMuted }}>
                  No blocked topics
                </div>
              ) : (
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                  {settings.blockedTopics.map((topic) => (
                    <span
                      key={topic}
                      style={{
                        padding: "5px 12px",
                        borderRadius: "9999px",
                        backgroundColor: "transparent",
                        border: `1px solid ${colors.borderStrong || "#3a3a3a"}`,
                        color: colors.textPrimary,
                        fontSize: "13px"
                      }}
                    >
                      {topic}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}