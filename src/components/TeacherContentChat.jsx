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

function extractDocumentTitle(html, fallback = "Untitled Draft") {
  if (!html) return fallback;
  const headingMatch = html.match(/<h[1-3][^>]*>(.*?)<\/h[1-3]>/i);
  if (headingMatch && headingMatch[1]) {
    const plainText = headingMatch[1].replace(/<[^>]+>/g, "").trim();
    if (plainText) return plainText.slice(0, 38);
  }
  return fallback;
}

function createEmptyTab(index = 1) {
  return {
    id: `tab-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: `New Tab ${index}`,
    messages: [],
    documentHtml: "",
    isOpen: true,
    updatedAt: Date.now()
  };
}

export default function TeacherContentChat() {
  const { classId } = useParams();
  const storageKey = `eduai_content_tabs_${classId || "default"}`;

  const [settings, setSettings] = useState(null);
  const [input, setInput] = useState("");
  const [tabs, setTabs] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore storage read errors
    }
    return [createEmptyTab(1)];
  });
  const [activeTabId, setActiveTabId] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        const firstOpen = Array.isArray(parsed) && parsed.find((t) => t.isOpen);
        if (firstOpen) return firstOpen.id;
      }
    } catch {
      // ignore
    }
    return null;
  });
  const [loadingTabId, setLoadingTabId] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [cardHovered, setCardHovered] = useState(false);

  const documentBoxRef = useRef(null);
  const menuContainerRef = useRef(null);

  const openTabs = tabs.filter((t) => t.isOpen);
  const activeTab =
    openTabs.find((t) => t.id === activeTabId) || openTabs[0] || null;
  const isLoading = Boolean(activeTab && loadingTabId === activeTab.id);

  useEffect(() => {
    if (!activeTab && openTabs.length > 0) {
      setActiveTabId(openTabs[0].id);
    }
  }, [activeTab, openTabs]);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(tabs));
      window.dispatchEvent(new Event("eduai-tabs-updated"));
    } catch {
      // ignore storage write errors
    }
  }, [tabs, storageKey]);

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
  }, [activeTab?.documentHtml, activeTab?.messages?.length, isLoading]);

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

  function handleNewTab() {
    const nextTab = createEmptyTab(tabs.length + 1);
    setTabs((prev) => [...prev, nextTab]);
    setActiveTabId(nextTab.id);
    setMenuOpen(false);
  }

  function handleCloseTab(e, tabId) {
    e.stopPropagation();
    setMenuOpen(false);

    setTabs((prev) => {
      const updated = prev.map((t) =>
        t.id === tabId ? { ...t, isOpen: false } : t
      );
      const remainingOpen = updated.filter((t) => t.isOpen);

      if (remainingOpen.length === 0) {
        const fresh = createEmptyTab(updated.length + 1);
        setActiveTabId(fresh.id);
        return [...updated, fresh];
      }

      if (activeTab?.id === tabId) {
        setActiveTabId(remainingOpen[remainingOpen.length - 1].id);
      }

      return updated;
    });
  }

  async function sendMessage(extraInstruction = null) {
    if (loadingTabId) return;
    const rawText = extraInstruction ?? input.trim();
    if (!rawText) return;

    setMenuOpen(false);

    let targetTab = activeTab;
    if (!targetTab) {
      targetTab = createEmptyTab(tabs.length + 1);
      setTabs((prev) => [...prev, targetTab]);
      setActiveTabId(targetTab.id);
    }

    const targetTabId = targetTab.id;
    const teacherMsg = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      role: "teacher",
      text: rawText
    };
    const nextHistory = [...targetTab.messages, teacherMsg];

    setTabs((prev) =>
      prev.map((t) =>
        t.id === targetTabId
          ? {
              ...t,
              messages: nextHistory,
              title:
                t.documentHtml === ""
                  ? rawText.slice(0, 32)
                  : t.title,
              updatedAt: Date.now()
            }
          : t
      )
    );
    setLoadingTabId(targetTabId);
    if (!extraInstruction) {
      setInput("");
    }

    try {
      const res = await fetch("https://eduai-api-iifp.onrender.com/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: rawText,
          history: nextHistory.map(({ role, text }) => ({ role, text })),
          currentDocument: targetTab.documentHtml,
          classId,
          behaviorSettings: settings
        })
      });

      const data = await res.json();
      const nextHtml = data.reply || "";
      const isNewTopic =
        data.docAction === "new" && Boolean(targetTab.documentHtml);

      if (isNewTopic && nextHtml) {
        const spawnedTab = {
          id: `tab-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          title: extractDocumentTitle(nextHtml, rawText.slice(0, 32)),
          messages: [
            teacherMsg,
            {
              id: `${Date.now()}-ai`,
              role: "ai",
              text: "Created document."
            }
          ],
          documentHtml: nextHtml,
          isOpen: true,
          updatedAt: Date.now()
        };

        setTabs((prev) =>
          prev
            .map((t) =>
              t.id === targetTabId
                ? { ...t, messages: targetTab.messages }
                : t
            )
            .concat(spawnedTab)
        );
        setActiveTabId(spawnedTab.id);
      } else {
        setTabs((prev) =>
          prev.map((t) => {
            if (t.id !== targetTabId) return t;
            const resolvedHtml = nextHtml || t.documentHtml;
            return {
              ...t,
              documentHtml: resolvedHtml,
              title: nextHtml
                ? extractDocumentTitle(nextHtml, t.title)
                : t.title,
              messages: [
                ...nextHistory,
                {
                  id: `${Date.now()}-ai`,
                  role: "ai",
                  text: nextHtml ? "Updated document." : "No content returned."
                }
              ],
              updatedAt: Date.now()
            };
          })
        );
      }
    } catch {
      setTabs((prev) =>
        prev.map((t) =>
          t.id === targetTabId
            ? {
                ...t,
                messages: [
                  ...nextHistory,
                  {
                    id: `${Date.now()}-err`,
                    role: "ai",
                    text: "Could not reach EDUAI right now."
                  }
                ]
              }
            : t
        )
      );
    } finally {
      setLoadingTabId(null);
    }
  }

  function handleExportPdf() {
    setMenuOpen(false);
    window.print();
  }

  const showMenuControls = menuOpen || cardHovered;
  const teacherMessages = (activeTab?.messages || []).filter(
    (m) => m.role === "teacher"
  );
  const documentHtml = activeTab?.documentHtml || "";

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

      {/* Top Browser-Style Tab Strip */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "6px",
          overflowX: "auto",
          paddingBottom: "8px",
          borderBottom: `1px solid ${colors.borderSubtle}`,
          flexShrink: 0
        }}
      >
        {openTabs.map((tab) => {
          const isCurrent = tab.id === activeTab?.id;
          return (
            <div
              key={tab.id}
              role="tab"
              aria-selected={isCurrent}
              onClick={() => {
                setActiveTabId(tab.id);
                setMenuOpen(false);
              }}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                padding: "7px 12px",
                borderRadius: spacing.radiusMd,
                backgroundColor: isCurrent ? colors.bgElevated : "transparent",
                border: `1px solid ${
                  isCurrent ? colors.borderStrong : colors.borderSubtle
                }`,
                color: isCurrent ? colors.textPrimary : colors.textSecondary,
                fontSize: typography.bodySm,
                fontWeight: isCurrent ? 600 : 400,
                cursor: "pointer",
                whiteSpace: "nowrap",
                transition: "background-color 0.15s ease, color 0.15s ease"
              }}
            >
              <span>{tab.title}</span>
              <button
                type="button"
                aria-label={`Close ${tab.title}`}
                onClick={(e) => handleCloseTab(e, tab.id)}
                style={{
                  background: "transparent",
                  border: "none",
                  color: colors.textMuted,
                  cursor: "pointer",
                  padding: "0 2px",
                  fontSize: "14px",
                  lineHeight: 1
                }}
              >
                ×
              </button>
            </div>
          );
        })}

        <button
          type="button"
          onClick={handleNewTab}
          aria-label="New tab"
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            width: "30px",
            height: "30px",
            borderRadius: spacing.radiusMd,
            backgroundColor: "transparent",
            border: `1px solid ${colors.borderSubtle}`,
            color: colors.textSecondary,
            cursor: "pointer",
            fontSize: "16px",
            flexShrink: 0
          }}
        >
          +
        </button>
      </div>

      {documentHtml || teacherMessages.length > 0 || isLoading ? (
        <div
          ref={documentBoxRef}
          onMouseEnter={() => setCardHovered(true)}
          onMouseLeave={() => setCardHovered(false)}
          style={{
            ...styles.canvasBox,
            position: "relative",
            paddingTop: "20px",
            display: "flex",
            flexDirection: "column",
            gap: "16px"
          }}
        >
          {teacherMessages.length > 0 && (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "8px",
                paddingBottom: documentHtml ? "12px" : "4px",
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
                    padding: "8px 12px",
                    fontSize: typography.bodySm,
                    lineHeight: 1.45
                  }}
                >
                  {msg.text}
                </div>
              ))}
            </div>
          )}

          {documentHtml && (
            <div style={{ position: "relative" }}>
              <div
                ref={menuContainerRef}
                style={{
                  position: "absolute",
                  top: "0px",
                  right: "0px",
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

              <div
                style={{ paddingRight: "38px" }}
                dangerouslySetInnerHTML={{ __html: documentHtml }}
              />
            </div>
          )}

          {isLoading && (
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
          disabled={isLoading}
          aria-label="Send"
        >
          {isLoading ? (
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