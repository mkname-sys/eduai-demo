//teacherControlPanel.jsx
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { appStyles as styles } from "../styles/appStyles";

export default function TeacherControlPanel() {
  const { classId } = useParams();

  const [settings, setSettings] = useState(null);
  const [message, setMessage] = useState("");
  const [showConfig, setShowConfig] = useState(false);
  const [conversation, setConversation] = useState([]);

  useEffect(() => {
    async function loadSettings() {
      const res = await fetch(
        `https://eduai-api-iifp.onrender.com/teacher/settings?classId=${classId}`
      );
      const data = await res.json();
      setSettings(data);
    }

    loadSettings();
  }, [classId]);

  async function sendMessage() {
    if (!message.trim()) return;

    const teacherMessage = message;

    setConversation((prev) => [
      ...prev,
      {
        role: "teacher",
        text: teacherMessage
      }
    ]);

    setMessage("");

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
            classId
          })
        }
      );

      const data = await res.json();

      if (data.settings) {
        setSettings(data.settings);
      }

      setConversation((prev) => [
        ...prev,
        {
          role: "assistant",
          text: data.confirmation || "The class AI has been updated."
        }
      ]);
    } catch (err) {
      console.error(err);

      setConversation((prev) => [
        ...prev,
        {
          role: "assistant",
          text: "I couldn't update the classroom configuration right now."
        }
      ]);
    }
  }

  if (!settings) {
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
              <div>{msg.text}</div>
            </div>
          ))}
        </div>
      )}

      <div style={styles.composerBox}>
        <input
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Describe how you'd like your class AI to behave..."
          style={styles.inputField}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              sendMessage();
            }
          }}
        />
        <button
          type="button"
          style={styles.primaryButton}
          onClick={sendMessage}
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
          onClick={() => setShowConfig(!showConfig)}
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
                {(settings.blockedTopics || []).length === 0 ? (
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