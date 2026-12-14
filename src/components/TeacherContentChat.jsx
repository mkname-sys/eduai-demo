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

function extractDocumentTitle(html, fallbackIndex = 1) {
  if (!html) return `Draft ${fallbackIndex}`;
  const headingMatch = html.match(/<h[1-3][^>]*>(.*?)<\/h[1-3]>/i);
  if (headingMatch && headingMatch[1]) {
    const plainText = headingMatch[1].replace(/<[^>]+>/g, "").trim();
    if (plainText) return plainText.slice(0, 42);
  }
  return `Draft ${fallbackIndex}`;
}

export default function TeacherContentChat() {
  const { classId } = useParams();
  const [settings, setSettings] = useState(null);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState([]);
  const [versions, setVersions] = useState([]);
  const [activeVersionIndex, setActiveVersionIndex] = useState(-1);
  const [loading, setLoading] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [cardHovered, setCardHovered] = useState(false);
  const documentBoxRef = useRef(null);
  const menuContainerRef = useRef(null);

  const activeVersion =
    activeVersionIndex >= 0 && versions[activeVersionIndex]
      ? versions[activeVersionIndex]
      : null;
  const documentHtml = activeVersion ? activeVersion.html : "";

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
  }, [documentHtml, messages.length, loading]);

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

    const teacherMsg = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      role: "teacher",
      text: rawText
    };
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
          history: newHistory.map(({ role, text }) => ({ role, text })),
          currentDocument: documentHtml,
          classId,
          behaviorSettings: settings
        })
      });

      const data = await res.json();
      const nextHtml = data.reply || "";

      if (nextHtml) {
        setVersions((prev) => {
          const nextIndex = prev.length;
          const nextEntry = {
            id: `${Date.now()}-${nextIndex}`,
            title: extractDocumentTitle(nextHtml, nextIndex + 1),
            prompt: rawText,
            html: nextHtml
          };
          const updated = [...prev, nextEntry];
          setActiveVersionIndex(updated.length - 1);
          return updated;
        });
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `${Date.now()}-ai-${Math.random().toString(36).slice(2, 7)}`,
          role: "ai",
          text: nextHtml ? "Updated document." : "No content returned."
        }
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `${Date.now()}-err-${Math.random().toString(36).slice(2, 7)}`,
          role: "ai",
          text: "Could not reach EDUAI right now."
        }
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleExportPdf() {
    setMenuOpen(false);
    window.print();
  }

  const showMenuControls = menuOpen || cardHovered;
  const teacherMessages = messages.filter((m) => m.role === "teacher");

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
        .eduai-thinking-dot:nth-child(2) {
          animation-delay: 0.15s;
        }
        .eduai-thinking-dot:nth-child(3) {
          animation-delay: 0.3s;
        }
      `}</style>

      {documentHtml || teacherMessages.length > 0 || loading ? (
        <div
          ref={documentBoxRef}
          onMouseEnter={() => setCardHovered(true)}
          onMouseLeave={() => setCardHovered(false)}
          style={{
            ...styles.canvasBox,
            position: "relative",
            paddingTop: documentHtml ? "44px" : "20px",
            display: "flex",
            flexDirection: "column",
            gap: "18px"
          }}
        >
          {teacherMessages.length > 0 && (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "8px",
                paddingBottom: documentHtml ? "14px" : "4px",
                borderBottom: documentHtml
                  ? `1px solid ${colors.borderSubtle}`
                  : "none"
              }}
            >
              {teacherMessages.map((msg) => (
                <div
                  key={msg.id}
                  style={{
                    alignSelf: "flex-end",
                    maxWidth: "82%",
                    backgroundColor: colors.bgElevated,
                    border: `1px solid ${colors.borderSubtle}`,
                    color: colors.textPrimary,
                    borderRadius: spacing.radiusMd,
                    padding: "9px 13px",
                    fontSize: typography.bodySm,
                    lineHeight: 1.45
                  }}
                >
                  {msg.text}
                </div>
              ))}
            </div>
          )}

          {versions.length > 1 && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "6px",
                flexWrap: "wrap"
              }}
            >
              {versions.map((ver, idx) => {
                const isActive = idx === activeVersionIndex;
                return (
                  <button
                    key={ver.id}
                    type="button"
                    onClick={() => setActiveVersionIndex(idx)}
                    style={{
                      backgroundColor: isActive ? colors.accentBg : colors.bgElevated,
                      color: isActive ? colors.accentText : colors.textSecondary,
                      border: `1px solid ${
                        isActive ? colors.accentBg : colors.borderSubtle
                      }`,
                      borderRadius: spacing.radiusPill,
                      padding: "4px 10px",
                      fontSize: "12px",
                      fontWeight: isActive ? 600 : 400,
                      cursor: "pointer"
                    }}
                  >
                    v{idx + 1}: {ver.title}
                  </button>
                );
              })}
            </div>
          )}

          {documentHtml && (
            <div style={{ position: "relative" }}>
              <div
                ref={menuContainerRef}
                style={{
                  position: "absolute",
                  top: "-32px",
                  right: 0,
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
                    border: `1px solid ${
                      showMenuControls ? colors.borderStrong : "transparent"
                    }`,
                    backgroundColor: showMenuControls
                      ? colors.bgHover
                      : "transparent",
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
          )}

          {loading && (
            <div
              aria-live="polite"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                color: colors.textSecondary,
                fontSize: typography.bodySm,
                padding: "4px 2px"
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
            <span style={{ display: "inline-flex", alignItems: "center", gap: "3px" }}>
              <span className="eduai-thinking-dot" />
              <span className="eduai-thinking-dot" />
              <span className="eduai-thinking-dot" />
            </span>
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