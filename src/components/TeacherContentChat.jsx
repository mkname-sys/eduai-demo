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
    turns: [],
    versions: [],
    activeVersionIndex: -1,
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
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((t) => ({
            ...t,
            turns: Array.isArray(t.turns) ? t.turns : [],
            versions: Array.isArray(t.versions) ? t.versions : [],
            activeVersionIndex:
              typeof t.activeVersionIndex === "number"
                ? t.activeVersionIndex
                : Array.isArray(t.versions)
                ? t.versions.length - 1
                : -1
          }));
        }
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

  const streamBoxRef = useRef(null);
  const menuContainerRef = useRef(null);

  const openTabs = tabs.filter((t) => t.isOpen);
  const activeTab =
    openTabs.find((t) => t.id === activeTabId) || openTabs[0] || null;
  const isLoading = Boolean(activeTab && loadingTabId === activeTab.id);

  const activeVersion =
    activeTab &&
    activeTab.activeVersionIndex >= 0 &&
    activeTab.versions[activeTab.activeVersionIndex]
      ? activeTab.versions[activeTab.activeVersionIndex]
      : null;
  const currentDocumentHtml = activeVersion ? activeVersion.html : "";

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
    if (streamBoxRef.current) {
      streamBoxRef.current.scrollTop = streamBoxRef.current.scrollHeight;
    }
  }, [activeTab?.turns?.length, activeTab?.activeVersionIndex, isLoading]);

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

  function handleSelectVersion(versionIndex) {
    if (!activeTab) return;
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? {
              ...t,
              activeVersionIndex: versionIndex,
              title:
                t.versions[versionIndex]?.title || t.title
            }
          : t
      )
    );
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
    const turnId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const flatHistory = [];
    targetTab.turns.forEach((turn) => {
      flatHistory.push({ role: "teacher", text: turn.prompt });
      if (turn.html) {
        flatHistory.push({ role: "ai", text: turn.html });
      }
    });
    flatHistory.push({ role: "teacher", text: rawText });

    const pendingTurn = {
      id: turnId,
      prompt: rawText,
      html: "",
      status: "loading"
    };

    setTabs((prev) =>
      prev.map((t) =>
        t.id === targetTabId
          ? {
              ...t,
              turns: [...t.turns, pendingTurn],
              title:
                t.versions.length === 0 ? rawText.slice(0, 32) : t.title,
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
          history: flatHistory,
          currentDocument: currentDocumentHtml,
          classId,
          behaviorSettings: settings
        })
      });

      const data = await res.json();
      const nextHtml = data.reply || "";

      setTabs((prev) =>
        prev.map((t) => {
          if (t.id !== targetTabId) return t;

          const updatedTurns = t.turns.map((turn) =>
            turn.id === turnId
              ? {
                  ...turn,
                  html: nextHtml || "<p>No content returned.</p>",
                  status: "done"
                }
              : turn
          );

          if (!nextHtml) {
            return { ...t, turns: updatedTurns, updatedAt: Date.now() };
          }

          const newTitle = extractDocumentTitle(nextHtml, t.title);
          const nextVersions = [
            ...t.versions,
            {
              id: `ver-${Date.now()}`,
              title: newTitle,
              prompt: rawText,
              html: nextHtml
            }
          ];

          return {
            ...t,
            title: newTitle,
            turns: updatedTurns,
            versions: nextVersions,
            activeVersionIndex: nextVersions.length - 1,
            updatedAt: Date.now()
          };
        })
      );
    } catch {
      setTabs((prev) =>
        prev.map((t) =>
          t.id === targetTabId
            ? {
                ...t,
                turns: t.turns.map((turn) =>
                  turn.id === turnId
                    ? {
                        ...turn,
                        html: "<p>Could not reach EDUAI right now.</p>",
                        status: "error"
                      }
                    : turn
                )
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

  const turns = activeTab?.turns || [];
  const versions = activeTab?.versions || [];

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
        .eduai-inline-prose {
          color: ${colors.textPrimary};
          font-size: 15.5px;
          line-height: 1.68;
          max-width: 820px;
        }
        .eduai-inline-prose h1,
        .eduai-inline-prose h2 {
          font-size: 21px;
          font-weight: 600;
          letter-spacing: -0.015em;
          color: ${colors.textPrimary};
          margin: 18px 0 10px;
        }
        .eduai-inline-prose h3 {
          font-size: 16.5px;
          font-weight: 600;
          color: ${colors.textPrimary};
          margin: 16px 0 6px;
        }
        .eduai-inline-prose p {
          margin: 0 0 12px;
          color: ${colors.textPrimary};
        }
        .eduai-inline-prose ul,
        .eduai-inline-prose ol {
          margin: 0 0 14px;
          padding-left: 22px;
        }
        .eduai-inline-prose li {
          margin-bottom: 6px;
        }
        .eduai-inline-prose blockquote {
          margin: 14px 0;
          padding: 12px 16px;
          background-color: ${colors.bgElevated};
          border-left: 3px solid ${colors.textPrimary};
          border-radius: 0 ${spacing.radiusMd} ${spacing.radiusMd} 0;
          color: ${colors.textPrimary};
        }
      `}</style>

      {/* Top Browser-Style Tab Strip */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
          paddingBottom: "10px",
          borderBottom: `1px solid ${colors.borderSubtle}`,
          flexShrink: 0
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "6px",
            overflowX: "auto"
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
                  padding: "6px 12px",
                  borderRadius: spacing.radiusMd,
                  backgroundColor: isCurrent ? colors.bgElevated : "transparent",
                  border: `1px solid ${
                    isCurrent ? colors.borderStrong : "transparent"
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
              width: "28px",
              height: "28px",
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

        {/* Selective Action Menu (only appears when content exists) */}
        {currentDocumentHtml && (
          <div ref={menuContainerRef} style={{ position: "relative", flexShrink: 0 }}>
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
                  menuOpen ? colors.borderStrong : colors.borderSubtle
                }`,
                backgroundColor: menuOpen ? colors.bgHover : colors.bgElevated,
                color: colors.textPrimary,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer"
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
                  gap: "2px",
                  zIndex: 20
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
        )}
      </div>

      {/* Version Strip (only shows when a tab has multiple revisions) */}
      {versions.length > 1 && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "6px",
            flexWrap: "wrap",
            paddingTop: "4px",
            flexShrink: 0
          }}
        >
          {versions.map((ver, idx) => {
            const isSelected = idx === activeTab.activeVersionIndex;
            return (
              <button
                key={ver.id}
                type="button"
                onClick={() => handleSelectVersion(idx)}
                style={{
                  backgroundColor: isSelected ? colors.accentBg : "transparent",
                  color: isSelected ? colors.accentText : colors.textSecondary,
                  border: `1px solid ${
                    isSelected ? colors.accentBg : colors.borderSubtle
                  }`,
                  borderRadius: spacing.radiusPill,
                  padding: "3px 10px",
                  fontSize: "12px",
                  fontWeight: isSelected ? 600 : 400,
                  cursor: "pointer"
                }}
              >
                v{idx + 1}
              </button>
            );
          })}
        </div>
      )}

      {/* Open Inline Stream (No Outer Container Box) */}
      {turns.length > 0 ? (
        <div
          ref={streamBoxRef}
          style={{
            flex: 1,
            overflowY: "auto",
            padding: "8px 4px 28px",
            display: "flex",
            flexDirection: "column",
            gap: "28px"
          }}
        >
          {turns.map((turn, index) => {
            const isLatestTurn = index === turns.length - 1;
            const renderedHtml =
              isLatestTurn &&
              activeVersion &&
              activeTab.activeVersionIndex !== versions.length - 1
                ? activeVersion.html
                : turn.html;

            return (
              <div
                key={turn.id}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "12px",
                  paddingBottom: index < turns.length - 1 ? "22px" : "0",
                  borderBottom:
                    index < turns.length - 1
                      ? `1px solid ${colors.borderSubtle}`
                      : "none"
                }}
              >
                {/* Teacher Prompt (Inline, No Heavy Bubble) */}
                <div
                  style={{
                    fontSize: "14px",
                    fontWeight: 500,
                    color: colors.textSecondary,
                    display: "flex",
                    alignItems: "center",
                    gap: "8px"
                  }}
                >
                  <span
                    style={{
                      width: "6px",
                      height: "6px",
                      borderRadius: "9999px",
                      backgroundColor: colors.textPrimary,
                      flexShrink: 0
                    }}
                  />
                  <span>{turn.prompt}</span>
                </div>

                {/* Inline AI Output Sitting Directly on Page Background */}
                {turn.status === "loading" ? (
                  <div
                    aria-live="polite"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "8px",
                      color: colors.textSecondary,
                      fontSize: typography.bodySm,
                      paddingLeft: "14px"
                    }}
                  >
                    <span>Thinking</span>
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "4px"
                      }}
                    >
                      <span className="eduai-thinking-dot" />
                      <span className="eduai-thinking-dot" />
                      <span className="eduai-thinking-dot" />
                    </span>
                  </div>
                ) : (
                  <div
                    className="eduai-inline-prose"
                    style={{ paddingLeft: "14px" }}
                    dangerouslySetInnerHTML={{ __html: renderedHtml }}
                  />
                )}
              </div>
            );
          })}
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

      {/* Bottom Composer */}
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