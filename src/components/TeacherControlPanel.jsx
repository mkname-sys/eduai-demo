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
  simplicity: "high-school",
  blockedTopics: [],
  customRules: []
};

const SUGGESTED_COMMANDS = [
  "Use a friendly tone",
  "Make explanations simpler",
  "Teach step-by-step",
  "Block politics",
  "Reset settings"
];

function createInitialGreeting() {
  return {
    id: `msg-${Date.now()}-welcome`,
    role: "assistant",
    text: "Tell me how you want EDUAI to behave in this class—for example, adjust the tone, change the reading level, block a topic, or add a rule.",
    changes: [],
    status: "done"
  };
}

export default function TeacherControlPanel() {
  const { classId } = useParams();
  const activeClassId = classId || "period1_science";
  const storageKey = `eduai_control_chat_${activeClassId}`;

  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return [createInitialGreeting()];
  });

  const scrollRef = useRef(null);
  const settingsPopoverRef = useRef(null);
  const hasConversation = messages.some((m) => m.role === "teacher");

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
        if (Array.isArray(parsed) && parsed.length > 0) {
          setMessages(parsed);
          return;
        }
      }
    } catch {
      // ignore
    }
    setMessages([createInitialGreeting()]);
  }, [storageKey]);

  // Persist chat history per class
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(messages));
    } catch {
      // ignore
    }
  }, [messages, storageKey]);

  // Auto-scroll to newest message
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, sending]);

  // Close Current Settings popover on outside click
  useEffect(() => {
    function handleOutsideClick(e) {
      if (
        settingsPopoverRef.current &&
        !settingsPopoverRef.current.contains(e.target)
      ) {
        setSettingsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  async function sendCommand(overrideText = null) {
    const clean = (overrideText ?? input).trim();
    if (!clean || sending) return;

    const teacherMsg = {
      id: `msg-${Date.now()}-t`,
      role: "teacher",
      text: clean,
      status: "done"
    };

    setMessages((prev) => [...prev, teacherMsg]);
    if (!overrideText) setInput("");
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
        "✓ Classroom Settings Updated\nThe changes are now active for this class.";

      setMessages((prev) => [
        ...prev,
        {
          id: `msg-${Date.now()}-a`,
          role: "assistant",
          text: replyText,
          changes: Array.isArray(data?.changes) ? data.changes : [],
          status: "done"
        }
      ]);
    } catch (err) {
      console.error("Teacher command error:", err);
      setMessages((prev) => [
        ...prev,
        {
          id: `msg-${Date.now()}-err`,
          role: "assistant",
          text: "Could not reach the EDUAI command engine right now. Please try again in a moment.",
          changes: [],
          status: "error"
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

      {/* Top Bar with ⚙ Current Settings Toggle */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "flex-end",
          paddingBottom: "10px",
          borderBottom: `1px solid ${colors.borderSubtle}`,
          flexShrink: 0,
          position: "relative"
        }}
      >
        <div ref={settingsPopoverRef} style={{ position: "relative" }}>
          <button
            type="button"
            onClick={() => setSettingsOpen((prev) => !prev)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "6px 12px",
              borderRadius: spacing.radiusMd,
              border: `1px solid ${
                settingsOpen ? colors.borderStrong : colors.borderSubtle
              }`,
              backgroundColor: settingsOpen ? colors.bgHover : colors.bgElevated,
              color: colors.textPrimary,
              fontSize: typography.bodySm,
              cursor: "pointer"
            }}
          >
            <span aria-hidden="true">⚙</span>
            <span>Current Settings</span>
          </button>

          {settingsOpen && (
            <div
              style={{
                position: "absolute",
                top: "40px",
                right: 0,
                width: "300px",
                backgroundColor: colors.bgSidebar,
                border: `1px solid ${colors.borderStrong}`,
                borderRadius: spacing.radiusMd,
                padding: "14px",
                boxShadow: "0 12px 28px rgba(0, 0, 0, 0.5)",
                zIndex: 25,
                display: "flex",
                flexDirection: "column",
                gap: "10px",
                fontSize: typography.bodySm,
                color: colors.textPrimary
              }}
            >
              <div style={{ fontWeight: 600, fontSize: "13px", color: colors.textSecondary }}>
                Active Config · {activeClassId}
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
                <div>
                  <div style={{ fontSize: "11px", color: colors.textMuted }}>Tone</div>
                  <div>{settings.tone}</div>
                </div>
                <div>
                  <div style={{ fontSize: "11px", color: colors.textMuted }}>Strictness</div>
                  <div>{settings.strictness}</div>
                </div>
                <div>
                  <div style={{ fontSize: "11px", color: colors.textMuted }}>Teaching Style</div>
                  <div>{settings.teachingStyle}</div>
                </div>
                <div>
                  <div style={{ fontSize: "11px", color: colors.textMuted }}>Reading Level</div>
                  <div>{settings.simplicity}</div>
                </div>
              </div>

              <div>
                <div style={{ fontSize: "11px", color: colors.textMuted, marginBottom: "4px" }}>
                  Blocked Topics
                </div>
                {settings.blockedTopics.length === 0 ? (
                  <div style={{ color: colors.textMuted, fontSize: "12px" }}>None</div>
                ) : (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                    {settings.blockedTopics.map((t) => (
                      <span
                        key={t}
                        style={{
                          padding: "2px 8px",
                          borderRadius: spacing.radiusPill,
                          backgroundColor: colors.bgElevated,
                          border: `1px solid ${colors.borderSubtle}`,
                          fontSize: "12px"
                        }}
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div style={{ fontSize: "11px", color: colors.textMuted, marginBottom: "4px" }}>
                  Custom Rules
                </div>
                {settings.customRules.length === 0 ? (
                  <div style={{ color: colors.textMuted, fontSize: "12px" }}>None</div>
                ) : (
                  <ul style={{ margin: 0, paddingLeft: "16px", fontSize: "12px" }}>
                    {settings.customRules.map((rule) => (
                      <li key={rule} style={{ marginBottom: "3px" }}>
                        {rule}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Main Conversational Area */}
      {!hasConversation ? (
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            paddingBottom: "24px"
          }}
        >
          <h2 style={styles.heroPromptHeading}>How should EDUAI teach this class?</h2>

          <div style={styles.suggestionGrid}>
            {SUGGESTED_COMMANDS.map((cmd) => (
              <button
                key={cmd}
                type="button"
                style={styles.suggestionChip}
                onClick={() => sendCommand(cmd)}
              >
                {cmd}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div
          ref={scrollRef}
          style={{
            flex: 1,
            overflowY: "auto",
            padding: "16px 4px 28px",
            display: "flex",
            flexDirection: "column",
            gap: "18px"
          }}
        >
          {messages.map((msg) => {
            if (msg.role === "teacher") {
              return (
                <div
                  key={msg.id}
                  style={{
                    alignSelf: "flex-end",
                    maxWidth: "75%",
                    fontSize: "14.5px",
                    color: colors.textPrimary,
                    backgroundColor: colors.bgElevated,
                    border: `1px solid ${colors.borderSubtle}`,
                    borderRadius: spacing.radiusMd,
                    padding: "9px 14px",
                    lineHeight: 1.45
                  }}
                >
                  {msg.text}
                </div>
              );
            }

            return (
              <div
                key={msg.id}
                style={{
                  alignSelf: "flex-start",
                  maxWidth: "820px",
                  fontSize: "15.5px",
                  lineHeight: 1.65,
                  color: colors.textPrimary,
                  whiteSpace: "pre-line"
                }}
              >
                <div>{msg.text}</div>
                {Array.isArray(msg.changes) && msg.changes.length > 0 && (
                  <ul style={{ margin: "8px 0 0", paddingLeft: "20px", color: colors.textSecondary }}>
                    {msg.changes.map((c, idx) => (
                      <li key={idx}>{c}</li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}

          {sending && (
            <div
              aria-live="polite"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                color: colors.textSecondary,
                fontSize: typography.bodySm
              }}
            >
              <span>Thinking</span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                <span className="eduai-thinking-dot" />
                <span className="eduai-thinking-dot" />
                <span className="eduai-thinking-dot" />
              </span>
            </div>
          )}
        </div>
      )}

      {/* Bottom Composer */}
      <div style={styles.composerBox}>
        <input
          style={styles.inputField}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              sendCommand();
            }
          }}
          placeholder="Tell EDUAI how to teach this class (e.g., 'Use a friendly tone and block politics')..."
          disabled={sending}
        />
        <button
          type="button"
          onClick={() => sendCommand()}
          disabled={sending || !input.trim()}
          style={{
            ...styles.sendButton,
            opacity: sending || !input.trim() ? 0.5 : 1,
            cursor: sending || !input.trim() ? "not-allowed" : "pointer"
          }}
        >
          ↑
        </button>
      </div>
    </div>
  );
}