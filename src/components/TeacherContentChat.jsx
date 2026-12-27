// src/components/TeacherContentChat.jsx
import { useState, useRef, useEffect } from "react";
import { useParams, useLocation } from "react-router-dom";
import {
  appStyles as styles,
  colors,
  spacing,
  typography,
  resizeTextarea
} from "../styles/appStyles";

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

function formatVersionLabel(ver, idx) {
  const raw = (ver?.prompt || ver?.label || "").trim();
  if (!raw) return `Draft ${idx + 1}`;
  return raw.length > 26 ? `${raw.slice(0, 26).trim()}…` : raw;
}

function createEmptyTab(index = 1) {
  return {
    id: `tab-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: `New Tab ${index}`,
    versions: [],
    activeVersionIndex: -1,
    isOpen: true,
    updatedAt: Date.now()
  };
}

function getNextTabNumber(openTabs) {
  const used = new Set();
  openTabs.forEach((t) => {
    const match = (t.title || "").match(/^New Tab (\d+)$/);
    if (match) used.add(Number(match[1]));
  });
  let n = 1;
  while (used.has(n)) n += 1;
  return n;
}

export default function TeacherContentChat() {
  const { classId } = useParams();
  const location = useLocation();
  const storageKey = `eduai_content_tabs_${classId || "default"}`;

  const [settings, setSettings] = useState(null);
  const [input, setInput] = useState("");
  const [tabs, setTabs] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const normalized = parsed.map((t) => {
            const migratedVersions = Array.isArray(t.versions)
              ? t.versions
              : Array.isArray(t.turns)
              ? t.turns
                  .filter((turn) => turn.html)
                  .map((turn, idx) => ({
                    id: turn.id || `ver-${idx}`,
                    title: extractDocumentTitle(turn.html, t.title || `Draft ${idx + 1}`),
                    prompt: turn.prompt || "",
                    html: turn.html,
                    status: turn.status || "done"
                  }))
              : [];

            return {
              id: t.id || `tab-${Date.now()}`,
              title: t.title || "Untitled Draft",
              versions: migratedVersions,
              activeVersionIndex:
                migratedVersions.length === 0
                  ? -1
                  : typeof t.activeVersionIndex === "number" &&
                    t.activeVersionIndex >= 0
                  ? Math.min(t.activeVersionIndex, migratedVersions.length - 1)
                  : migratedVersions.length - 1,
              isOpen: t.isOpen !== false,
              updatedAt: t.updatedAt || Date.now()
            };
          });

          const hasOpen = normalized.some((t) => t.isOpen);
          return hasOpen ? normalized : [createEmptyTab(1)];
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

  const viewBoxRef = useRef(null);
  const menuContainerRef = useRef(null);
  const composerInputRef = useRef(null);

  const openTabs = tabs.filter((t) => t.isOpen);
  const activeTab =
    openTabs.find((t) => t.id === activeTabId) || openTabs[0] || null;
  const isLoading = Boolean(activeTab && loadingTabId === activeTab.id);

  const versions = activeTab?.versions || [];
  const activeVersion =
    activeTab &&
    activeTab.activeVersionIndex >= 0 &&
    versions[activeTab.activeVersionIndex]
      ? versions[activeTab.activeVersionIndex]
      : null;

  useEffect(() => {
    resizeTextarea(composerInputRef.current, 160);
  }, [input, activeTab?.id]);

  useEffect(() => {
    const reopenTabId = location.state?.reopenTabId;
    if (!reopenTabId) return;

    setTabs((prev) => {
      const targetExists = prev.some((t) => t.id === reopenTabId);
      if (!targetExists) return prev;
      return prev.map((t) => {
        if (t.id !== reopenTabId) return t;
        const len = t.versions?.length || 0;
        const nextIdx =
          len === 0
            ? -1
            : typeof t.activeVersionIndex === "number" && t.activeVersionIndex >= 0
            ? Math.min(t.activeVersionIndex, len - 1)
            : len - 1;
        return {
          ...t,
          isOpen: true,
          activeVersionIndex: nextIdx
        };
      });
    });
    setActiveTabId(reopenTabId);
  }, [location.state?.reopenTabId, location.state?.reopenedAt]);

  useEffect(() => {
    function handleExternalDelete(event) {
      const deletedTabId = event?.detail?.deletedTabId;
      if (!deletedTabId) return;

      setTabs((prev) => {
        const filtered = prev.filter((t) => t.id !== deletedTabId);
        const openRemaining = filtered.filter((t) => t.isOpen);

        if (openRemaining.length === 0) {
          const fresh = createEmptyTab(1);
          setActiveTabId(fresh.id);
          return [...filtered, fresh];
        }

        if (activeTabId === deletedTabId) {
          setActiveTabId(openRemaining[openRemaining.length - 1].id);
        }

        return filtered;
      });
    }

    window.addEventListener("eduai-tab-deleted", handleExternalDelete);
    return () => window.removeEventListener("eduai-tab-deleted", handleExternalDelete);
  }, [activeTabId]);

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
    if (viewBoxRef.current) {
      viewBoxRef.current.scrollTop = 0;
    }
  }, [activeTab?.id, activeTab?.activeVersionIndex]);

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
    setTabs((prev) => {
      const currentOpen = prev.filter((t) => t.isOpen);
      const nextTab = createEmptyTab(getNextTabNumber(currentOpen));
      setActiveTabId(nextTab.id);
      return [...prev, nextTab];
    });
    setMenuOpen(false);
  }

  function handleCloseTab(e, tabId) {
    e.stopPropagation();
    setMenuOpen(false);

    setTabs((prev) => {
      const updated = prev.map((t) =>
        t.id === tabId ? { ...t, isOpen: false } : t
      );
      const cleaned = updated.filter(
        (t) => t.isOpen || (Array.isArray(t.versions) && t.versions.length > 0)
      );
      const remainingOpen = cleaned.filter((t) => t.isOpen);

      if (remainingOpen.length === 0) {
        const fresh = createEmptyTab(1);
        setActiveTabId(fresh.id);
        return [...cleaned, fresh];
      }

      if (activeTab?.id === tabId) {
        setActiveTabId(remainingOpen[remainingOpen.length - 1].id);
      }

      return cleaned;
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
              title: t.versions[versionIndex]?.title || t.title
            }
          : t
      )
    );
    if (viewBoxRef.current) {
      viewBoxRef.current.scrollTop = 0;
    }
  }

  function handleAddVersionSlot() {
    if (!activeTab || isLoading) return;
    const baseHtml = activeVersion?.html || "";
    const newVerId = `ver-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const draftVersion = {
      id: newVerId,
      title: activeTab.title,
      prompt: "",
      html: baseHtml,
      status: "done"
    };

    setTabs((prev) =>
      prev.map((t) => {
        if (t.id !== activeTab.id) return t;
        const nextVersions = [...t.versions, draftVersion];
        return {
          ...t,
          versions: nextVersions,
          activeVersionIndex: nextVersions.length - 1,
          updatedAt: Date.now()
        };
      })
    );

    setInput("");
    if (composerInputRef.current) {
      composerInputRef.current.style.height = "auto";
    }
    setTimeout(() => composerInputRef.current?.focus(), 0);
  }

  function handleDeleteVersion(e, versionIndex) {
    e.stopPropagation();
    if (!activeTab) return;

    setTabs((prev) =>
      prev.map((t) => {
        if (t.id !== activeTab.id) return t;
        const nextVersions = t.versions.filter((_, idx) => idx !== versionIndex);

        if (nextVersions.length === 0) {
          return {
            ...t,
            versions: [],
            activeVersionIndex: -1,
            title: "Untitled Draft",
            updatedAt: Date.now()
          };
        }

        let nextActiveIdx = 0;
        if (nextVersions.length > 1) {
          if (versionIndex < t.activeVersionIndex) {
            nextActiveIdx = t.activeVersionIndex - 1;
          } else {
            nextActiveIdx = Math.min(t.activeVersionIndex, nextVersions.length - 1);
          }
        }

        const chosenVersion = nextVersions[nextActiveIdx];
        return {
          ...t,
          versions: nextVersions,
          activeVersionIndex: nextActiveIdx,
          title: chosenVersion?.title || extractDocumentTitle(chosenVersion?.html, t.title),
          updatedAt: Date.now()
        };
      })
    );

    if (viewBoxRef.current) {
      viewBoxRef.current.scrollTop = 0;
    }
  }

  async function sendMessage(extraInstruction = null) {
    if (loadingTabId) return;
    const rawText = extraInstruction ?? input.trim();
    if (!rawText) return;

    setMenuOpen(false);

    let targetTab = activeTab;
    if (!targetTab) {
      targetTab = createEmptyTab(1);
      setTabs((prev) => [...prev, targetTab]);
      setActiveTabId(targetTab.id);
    }

    const targetTabId = targetTab.id;
    const isReplacingEmptyDraftSlot =
      activeVersion && !activeVersion.prompt && Boolean(activeVersion.html);
    const versionId = isReplacingEmptyDraftSlot
      ? activeVersion.id
      : `ver-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const baseHtml = activeVersion?.html || "";

    const historyPayload = [];
    targetTab.versions.forEach((v) => {
      if (v.prompt) historyPayload.push({ role: "teacher", text: v.prompt });
      if (v.html) historyPayload.push({ role: "ai", text: v.html });
    });
    historyPayload.push({ role: "teacher", text: rawText });

    const pendingVersion = {
      id: versionId,
      title: targetTab.versions.length === 0 ? rawText.slice(0, 32) : targetTab.title,
      prompt: rawText,
      html: baseHtml,
      status: "loading"
    };

    setTabs((prev) =>
      prev.map((t) => {
        if (t.id !== targetTabId) return t;
        if (isReplacingEmptyDraftSlot) {
          const updatedVersions = t.versions.map((v) =>
            v.id === versionId ? pendingVersion : v
          );
          return {
            ...t,
            versions: updatedVersions,
            updatedAt: Date.now()
          };
        }
        const nextVersions = [...t.versions, pendingVersion];
        return {
          ...t,
          title: nextVersions.length === 1 ? rawText.slice(0, 32) : t.title,
          versions: nextVersions,
          activeVersionIndex: nextVersions.length - 1,
          updatedAt: Date.now()
        };
      })
    );

    setLoadingTabId(targetTabId);
    if (!extraInstruction) {
      setInput("");
      if (composerInputRef.current) {
        composerInputRef.current.style.height = "auto";
      }
    }

    try {
      const res = await fetch("https://eduai-api-iifp.onrender.com/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: rawText,
          history: historyPayload,
          currentDocument: baseHtml,
          classId,
          behaviorSettings: settings
        })
      });

      const data = await res.json();
      const nextHtml = data.reply || "";

      setTabs((prev) =>
        prev.map((t) => {
          if (t.id !== targetTabId) return t;
          const resolvedHtml = nextHtml || baseHtml || "<p>No content returned.</p>";
          const newTitle = nextHtml
            ? extractDocumentTitle(nextHtml, t.title)
            : t.title;

          const updatedVersions = t.versions.map((v) =>
            v.id === versionId
              ? {
                  ...v,
                  title: newTitle,
                  html: resolvedHtml,
                  status: "done"
                }
              : v
          );

          const activeIdx = updatedVersions.findIndex((v) => v.id === versionId);

          return {
            ...t,
            title: newTitle,
            versions: updatedVersions,
            activeVersionIndex: activeIdx >= 0 ? activeIdx : updatedVersions.length - 1,
            updatedAt: Date.now()
          };
        })
      );
    } catch {
      setTabs((prev) =>
        prev.map((t) => {
          if (t.id !== targetTabId) return t;
          const updatedVersions = t.versions.map((v) =>
            v.id === versionId
              ? {
                  ...v,
                  html: baseHtml || "<p>Could not reach EDUAI right now.</p>",
                  status: "error"
                }
              : v
          );
          return {
            ...t,
            versions: updatedVersions
          };
        })
      );
    } finally {
      setLoadingTabId(null);
    }
  }

  function handleExportPdf() {
    setMenuOpen(false);
    window.print();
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
          overflow-wrap: anywhere;
          word-break: break-word;
        }
        .eduai-inline-prose h1,
        .eduai-inline-prose h2 {
          font-size: 21px;
          font-weight: 600;
          letter-spacing: -0.015em;
          color: ${colors.textPrimary};
          margin: 14px 0 10px;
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
          margin-bottom: 8px;
        }
        .eduai-inline-prose blockquote {
          margin: 14px 0;
          padding: 12px 16px;
          background-color: ${colors.bgElevated};
          border-left: 3px solid ${colors.textPrimary};
          border-radius: 0 ${spacing.radiusMd} ${spacing.radiusMd} 0;
          color: ${colors.textPrimary};
        }

        @media print {
          @page {
            margin: 0.6in;
          }

          html,
          body,
          #root {
            height: auto !important;
            min-height: 0 !important;
            overflow: visible !important;
            background: #ffffff !important;
          }

          aside,
          nav,
          .eduai-no-print {
            display: none !important;
          }

          div {
            overflow: visible !important;
            height: auto !important;
            max-height: none !important;
            box-shadow: none !important;
          }

          .eduai-inline-prose,
          .eduai-inline-prose h1,
          .eduai-inline-prose h2,
          .eduai-inline-prose h3,
          .eduai-inline-prose p,
          .eduai-inline-prose li,
          .eduai-inline-prose blockquote {
            color: #111111 !important;
            background: transparent !important;
            max-width: 100% !important;
          }

          .eduai-inline-prose blockquote {
            border-left-color: #111111 !important;
          }

          .eduai-inline-prose h2,
          .eduai-inline-prose h3,
          .eduai-inline-prose p,
          .eduai-inline-prose li,
          .eduai-inline-prose blockquote {
            break-inside: avoid;
          }
        }
      `}</style>

      {/* Top Browser-Style Tab Strip */}
      <div
        className="eduai-no-print"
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

        {/* Selective Action Menu */}
        {activeVersion?.html && (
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

      {/* Prompt-Labeled Version Strip + Add Version Button */}
      {versions.length > 0 && (
        <div
          className="eduai-no-print"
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
            const labelText = formatVersionLabel(ver, idx);
            return (
              <div
                key={ver.id}
                title={ver.prompt || labelText}
                onClick={() => handleSelectVersion(idx)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  backgroundColor: isSelected ? "#3b82f6" : "transparent",
                  color: isSelected ? "#ffffff" : colors.textSecondary,
                  border: `1px solid ${
                    isSelected ? "#60a5fa" : colors.borderSubtle
                  }`,
                  borderRadius: spacing.radiusPill,
                  padding: "3px 10px",
                  fontSize: "12px",
                  fontWeight: isSelected ? 600 : 400,
                  cursor: "pointer",
                  maxWidth: "220px"
                }}
              >
                <span
                  style={{
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap"
                  }}
                >
                  {labelText}
                </span>
                <button
                  type="button"
                  aria-label={`Delete version ${labelText}`}
                  onClick={(e) => handleDeleteVersion(e, idx)}
                  style={{
                    background: "transparent",
                    border: "none",
                    color: "inherit",
                    opacity: isSelected ? 0.9 : 0.65,
                    cursor: "pointer",
                    padding: 0,
                    fontSize: "13px",
                    lineHeight: 1,
                    flexShrink: 0
                  }}
                >
                  ×
                </button>
              </div>
            );
          })}

          <button
            type="button"
            onClick={handleAddVersionSlot}
            disabled={isLoading}
            aria-label="Add version"
            title="Add new version"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              height: "24px",
              padding: "0 8px",
              borderRadius: spacing.radiusPill,
              backgroundColor: "transparent",
              border: `1px dashed ${colors.borderSubtle}`,
              color: colors.textSecondary,
              cursor: isLoading ? "not-allowed" : "pointer",
              fontSize: "13px",
              lineHeight: 1
            }}
          >
            +
          </button>
        </div>
      )}

      {/* Active Version View */}
      {activeVersion ? (
        <div
          ref={viewBoxRef}
          className="eduai-print-scroll"
          style={{
            flex: 1,
            overflowY: "auto",
            padding: "8px 4px 28px",
            display: "flex",
            flexDirection: "column",
            gap: "18px"
          }}
        >
          {activeVersion.prompt && (
            <div
              className="eduai-no-print"
              style={{
                alignSelf: "flex-end",
                maxWidth: "75%",
                fontSize: "14px",
                color: colors.textPrimary,
                backgroundColor: colors.bgElevated,
                border: `1px solid ${colors.borderSubtle}`,
                borderRadius: spacing.radiusMd,
                padding: "8px 13px",
                lineHeight: 1.45,
                overflowWrap: "anywhere",
                wordBreak: "break-word"
              }}
            >
              {activeVersion.prompt}
            </div>
          )}

          {activeVersion.status === "loading" ? (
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
              dangerouslySetInnerHTML={{ __html: activeVersion.html }}
            />
          )}
        </div>
      ) : (
        <div
          className="eduai-no-print"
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
      <div className="eduai-no-print" style={styles.composerBox}>
        <textarea
          ref={composerInputRef}
          rows={1}
          style={styles.inputField}
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            resizeTextarea(e.target, 160);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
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