// src/components/TeacherControlPanel.jsx
import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { appStyles as styles, resizeTextarea } from "../styles/appStyles";

const DEFAULT_SETTINGS = {
  tone: "friendly",
  strictness: "medium",
  teachingStyle: "step-by-step",
  simplicity: "middle-school",
  blockedTopics: [],
  customRules: []
};

function normalizeSettings(raw) {
  const source =
    raw && typeof raw === "object" && raw.settings && typeof raw.settings === "object"
      ? raw.settings
      : raw && typeof raw === "object"
      ? raw
      : {};

  return {
    ...DEFAULT_SETTINGS,
    ...source,
    blockedTopics: Array.isArray(source.blockedTopics) ? source.blockedTopics : [],
    customRules: Array.isArray(source.customRules) ? source.customRules : []
  };
}

export default function TeacherControlPanel() {
  const { classId } = useParams();
  const activeClassId = classId || "period1_science";

  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [showConfig, setShowConfig] = useState(false);
  const [conversation, setConversation] = useState([]);

  const textareaRef = useRef(null);

  useEffect(() => {
    resizeTextarea(textareaRef.current, 160);
  }, [message, loading]);

  useEffect(() => {
    let cancelled = false;

    async function loadSettings() {
      setLoading(true);
      try {
        const res = await fetch(
          `https://eduai-api-iifp.onrender.com/teacher/settings?classId=${encodeURIComponent(
            activeClassId
          )}`
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!cancelled) {
          setSettings(normalizeSettings(data));
        }
      } catch (err) {
        console.error("Failed to load teacher settings:", err);
        if (!cancelled) {
          setSettings(DEFAULT_SETTINGS);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadSettings();
    return () => {
      cancelled = true;
    };
  }, [activeClassId]);

  async function sendMessage() {
    const teacherMessage = message.trim();
    if (!teacherMessage || sending) return;

    setConversation((prev) => [
      ...prev,
      {
        role: "teacher",
        text: teacherMessage
      }
    ]);

    setMessage("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
    setSending(true);

    try {
      const res = await fetch(
        "https://eduai-api-iifp.onrender.com/teacher/command",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            message: teacherMessage,
            classId: activeClassId
          })
        }
      );

      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();

      if (data?.settings) {
        setSettings(normalizeSettings(data.settings));
      }

      setConversation((prev) => [
        ...prev,
        {
          role: "assistant",
          text:
            data?.confirmation ||
            data?.reply ||
            data?.message ||
            "Got it — I've updated your classroom AI settings."
        }
      ]);
    } catch (err) {
      console.error(err);
      setConversation((prev) => [
        ...prev,
        {
          role: "assistant",
          text: "I ran into a snag updating the classroom settings just now — mind trying that again?"
        }
      ]);
    } finally {
      setSending(false);
    }
  }

  if (loading) {
    return (
      <div style={styles.workspaceInner}>
        <p style={styles.pageSubtitle}>Loading Classroom Assistant...</p>
      </div>
    );
  }

  return (
    <div style={styles.workspaceInner}>
      <div style={styles.pageHeader}>
        <h1 style={styles.pageTitle}>AI Controls</h1>
        <p style={styles.pageSubtitle}>
          How would you like your class AI to behave today?
        </p>
      </div>

      {conversation.length > 0 && (
        <div style={{ marginBottom: "18px" }}>
          {conversation.map((msg, index) => (
            <div key={index} style={styles.messageRow}>
              <div style={styles.messageRole}>
                {msg.role === "teacher" ? "Teacher" : "EDUAI"}
              </div>
              <div
                style={{
                  whiteSpace: "pre-line",
                  overflowWrap: "anywhere",
                  wordBreak: "break-word"
                }}
              >
                {msg.text}
              </div>
            </div>
          ))}
        </div>
      )}

      <div style={styles.composerBox}>
        <textarea
          ref={textareaRef}
          rows={1}
          value={message}
          onChange={(e) => {
            setMessage(e.target.value);
            resizeTextarea(e.target, 160);
          }}
          placeholder="Describe how you'd like your class AI to behave..."
          style={styles.inputField}
          disabled={sending}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              sendMessage();
            }
          }}
        />
        <button
          type="button"
          style={{
            ...styles.primaryButton,
            opacity: sending || !message.trim() ? 0.5 : 1,
            cursor: sending || !message.trim() ? "not-allowed" : "pointer"
          }}
          onClick={sendMessage}
          disabled={sending || !message.trim()}
          aria-label="Send"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 19V5" />
            <path d="m5 12 7-7 7 7" />
          </svg>
        </button>
      </div>

      <div style={styles.panelSection}>
        <button
          type="button"
          style={styles.secondaryButton}
          onClick={() => setShowConfig((prev) => !prev)}
        >
          {showConfig
            ? "Hide Current AI Configuration"
            : "Show Current AI Configuration"}
        </button>

        {showConfig && (
          <div style={{ ...styles.panelCard, marginTop: "12px" }}>
            <div style={styles.statsRow}>
              <div>
                <div style={styles.statLabel}>Tone</div>
                <div>{settings.tone}</div>
              </div>
              <div>
                <div style={styles.statLabel}>Strictness</div>
                <div>{settings.strictness}</div>
              </div>
              <div>
                <div style={styles.statLabel}>Style</div>
                <div>{settings.teachingStyle}</div>
              </div>
              <div>
                <div style={styles.statLabel}>Reading Level</div>
                <div>{settings.simplicity}</div>
              </div>
            </div>

            <div>
              <div style={styles.statLabel}>Blocked Topics</div>
              <div style={styles.actionToolbar}>
                {settings.blockedTopics.length === 0 ? (
                  <span style={styles.pageSubtitle}>No blocked topics</span>
                ) : (
                  settings.blockedTopics.map((topic, index) => (
                    <span key={index} style={styles.pillTag}>
                      {topic}
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}