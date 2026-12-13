import { useState, useRef, useEffect } from "react";
import { useParams } from "react-router-dom";
import { appStyles as styles } from "../styles/appStyles";

const SUGGESTED_PROMPTS = [
  "Generate a Lesson Plan",
  "Create a Quiz",
  "Generate a Rubric",
  "Create a Worksheet",
  "Generate a Diagram"
];

export default function TeacherContentChat() {
  const { classId } = useParams();
  const [className, setClassName] = useState("");
  const [settings, setSettings] = useState(null);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState([]);
  const [documentHtml, setDocumentHtml] = useState("");
  const [loading, setLoading] = useState(false);
  const documentBoxRef = useRef(null);

  useEffect(() => {
    async function loadClassData() {
      const res = await fetch(
        `https://eduai-api-iifp.onrender.com/class/info?classId=${classId}`
      );
      const data = await res.json();
      setClassName(data.name || classId);

      const settingsRes = await fetch(
        `https://eduai-api-iifp.onrender.com/teacher/settings?classId=${classId}`
      );
      const settingsData = await settingsRes.json();
      setSettings(settingsData);
    }

    loadClassData();
  }, [classId]);

  useEffect(() => {
    if (documentBoxRef.current) {
      documentBoxRef.current.scrollTop = documentBoxRef.current.scrollHeight;
    }
  }, [documentHtml]);

  async function sendMessage(extraInstruction = null) {
    if (loading) return;
    const rawText = extraInstruction ?? input.trim();
    if (!rawText) return;

    const teacherMsg = { role: "teacher", text: rawText };
    const newHistory = [...messages, teacherMsg];

    setMessages(newHistory);
    setLoading(true);
    if (!extraInstruction) {
      setInput("");
    }

    try {
      const res = await fetch("https://eduai-api-iifp.onrender.com/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: rawText,
          history: newHistory,
          currentDocument: documentHtml,
          classId,
          behaviorSettings: settings
        })
      });

      const data = await res.json();
      setMessages((prev) => [...prev, { role: "ai", text: "Document updated." }]);
      setDocumentHtml(data.reply || "");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={styles.workspaceInner}>
      <div style={styles.pageHeader}>
        <h1 style={styles.pageTitle}>Content Studio — {className}</h1>
        <p style={styles.pageSubtitle}>
          Create lessons, quizzes, rubrics, worksheets, and diagrams in one workspace.
        </p>
      </div>

      {documentHtml ? (
        <div
          ref={documentBoxRef}
          style={styles.canvasBox}
          dangerouslySetInnerHTML={{ __html: documentHtml }}
        />
      ) : (
        <div>
          <h2 style={styles.heroPromptHeading}>
            What would you like to create today?
          </h2>
          <p style={styles.pageSubtitle}>
            Start with a suggestion or describe what you need for your class.
          </p>

          <div style={styles.suggestionGrid}>
            {SUGGESTED_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                style={styles.suggestionChip}
                onClick={() => sendMessage(prompt)}
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>
      )}

      <div style={styles.composerBox}>
        <input
          style={styles.inputField}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              sendMessage();
            }
          }}
          placeholder="Describe the lesson, quiz, rubric, or worksheet you want to create..."
        />
        <button
          type="button"
          style={styles.primaryButton}
          onClick={() => sendMessage()}
          disabled={loading}
          aria-label="Send"
        >
          {loading ? (
            <span style={{ fontSize: "12px", fontWeight: 700 }}>•••</span>
          ) : (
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
          )}
        </button>
      </div>

      <div style={styles.actionToolbar}>
        <button
          type="button"
          style={styles.secondaryButton}
          onClick={() => sendMessage("Improve the document.")}
        >
          Improve
        </button>
        <button
          type="button"
          style={styles.secondaryButton}
          onClick={() => sendMessage("Simplify the document.")}
        >
          Simplify
        </button>
        <button
          type="button"
          style={styles.secondaryButton}
          onClick={() => sendMessage("Add a worksheet.")}
        >
          Worksheet
        </button>
        <button
          type="button"
          style={styles.secondaryButton}
          onClick={() => sendMessage("Add a quiz.")}
        >
          Quiz
        </button>
        <button
          type="button"
          style={styles.secondaryButton}
          onClick={() => sendMessage("Add a diagram.")}
        >
          Diagram
        </button>
        <button type="button" style={styles.secondaryButton}>
          Export PDF
        </button>
      </div>
    </div>
  );
}