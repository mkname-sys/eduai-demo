import { useState, useRef, useEffect } from "react";
import { useParams } from "react-router-dom";
import { appStyles as styles, colors, spacing, typography } from "../styles/appStyles";

const SUGGESTED_PROMPTS = [
  "Generate a Lesson Plan",
  "Create a Quiz",
  "Generate a Rubric",
  "Create a Worksheet",
  "Generate a Diagram"
];

const DOCUMENT_ACTIONS = [
  { label: "Improve", prompt: "Improve the document." },
  { label: "Simplify", prompt: "Simplify the document." },
  { label: "Worksheet", prompt: "Add a worksheet." },
  { label: "Quiz", prompt: "Add a quiz." },
  { label: "Diagram", prompt: "Add a diagram." }
];

export default function TeacherContentChat() {
  const { classId } = useParams();
  const [settings, setSettings] = useState(null);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState([]);
  const [documentHtml, setDocumentHtml] = useState("");
  const [loading, setLoading] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [cardHovered, setCardHovered] = useState(false);
  const documentBoxRef = useRef(null);
  const menuContainerRef = useRef(null);

  useEffect(() => {
    async function loadClassData() {
      await fetch(
        `https://eduai-api-iifp.onrender.com/class/info?classId=${classId}`
      );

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

  useEffect(() => {
    function handleOutsideClick(event) {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(event.target)
      ) {
        setMenuOpen(false);
      }
    }

    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  async function sendMessage(extraInstruction = null) {
    if (loading) return;
    const rawText = extraInstruction ?? input.trim();
    if (!rawText) return;

    setMenuOpen(false);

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

  function handleExportPdf() {
    setMenuOpen(false);
    window.print();
  }

  const showMenuControls = menuOpen || cardHovered;

  return (
    <div style={styles.workspaceInner}>
      {documentHtml ? (
        <div
          ref={documentBoxRef}
          onMouseEnter={() => setCardHovered(true)}
          onMouseLeave={() => setCardHovered(false)}
          style={{
            ...styles.canvasBox,
            position: "relative",
            paddingTop: "44px"
          }}
        >
          <div
            ref={menuContainerRef}
            style={{
              position: "absolute",
              top: "12px",
              right: "12px",
              zIndex: 15
            }}
          >
            <button
              type="button"
              aria-label="Document actions"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((prev) => !prev)}
              style={{
                width: "30px",
                height: "30px",
                borderRadius: spacing.radiusSm,
                border: `1px solid ${showMenuControls ? colors.borderStrong : "transparent"}`,
                backgroundColor: showMenuControls ? colors.bgHover : "transparent",
                color: colors.textPrimary,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                opacity: showMenuControls ? 1 : 0.65,
                transition: "opacity 0.15s ease, background-color 0.15s ease"
              }}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <circle cx="12" cy="5" r="2" />
                <circle cx="12" cy="12" r="2" />
                <circle cx="12" cy="19" r="2" />
              </svg>
            </button>

            {menuOpen && (
              <div
                role="menu"
                style={{
                  position: "absolute",
                  top: "36px",
                  right: 0,
                  minWidth: "168px",
                  backgroundColor: colors.bgSidebar,
                  border: `1px solid ${colors.borderStrong}`,
                  borderRadius: spacing.radiusMd,
                  padding: "6px",
                  boxShadow: "0 12px 28px rgba(0, 0, 0, 0.5)",
                  display: "flex",
                  flexDirection: "column",
                  gap: "2px"
                }}
              >
                {DOCUMENT_ACTIONS.map((action) => (
                  <button
                    key={action.label}
                    type="button"
                    role="menuitem"
                    onClick={() => sendMessage(action.prompt)}
                    style={{
                      width: "100%",
                      textAlign: "left",
                      backgroundColor: "transparent",
                      border: "none",
                      borderRadius: spacing.radiusSm,
                      padding: "8px 10px",
                      color: colors.textPrimary,
                      fontSize: typography.bodySm,
                      fontFamily: typography.fontSans,
                      cursor: "pointer"
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor = colors.bgHover;
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = "transparent";
                    }}
                  >
                    {action.label}
                  </button>
                ))}

                <div
                  style={{
                    height: "1px",
                    backgroundColor: colors.borderSubtle,
                    margin: "4px 6px"
                  }}
                />

                <button
                  type="button"
                  role="menuitem"
                  onClick={handleExportPdf}
                  style={{
                    width: "100%",
                    textAlign: "left",
                    backgroundColor: "transparent",
                    border: "none",
                    borderRadius: spacing.radiusSm,
                    padding: "8px 10px",
                    color: colors.textPrimary,
                    fontSize: typography.bodySm,
                    fontFamily: typography.fontSans,
                    cursor: "pointer"
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = colors.bgHover;
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = "transparent";
                  }}
                >
                  Export PDF
                </button>
              </div>
            )}
          </div>

          <div dangerouslySetInnerHTML={{ __html: documentHtml }} />
        </div>
      ) : (
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            paddingBottom: "24px"
          }}
        >
          <h2 style={styles.heroPromptHeading}>What would you like to create?</h2>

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
    </div>
  );
}