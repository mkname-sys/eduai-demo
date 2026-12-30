// src/components/TeacherContentChat.jsx
import { useState, useRef, useEffect } from "react";
import { useParams, useLocation } from "react-router-dom";
import DOMPurify from "dompurify";
import {
  appStyles as styles,
  colors,
  spacing,
  typography,
  resizeTextarea
} from "../styles/appStyles";

const SUGGESTED_PROMPTS = [
  { label: "Generate a Lesson Plan", prompt: "Generate a Lesson Plan", contentType: "lesson" },
  { label: "Create a Quiz", prompt: "Create a Quiz", contentType: "quiz" },
  { label: "Generate a Rubric", prompt: "Generate a Rubric", contentType: "rubric" },
  { label: "Create a Worksheet", prompt: "Create a Worksheet", contentType: "worksheet" },
  { label: "Find a Reference Visual", prompt: "Find a reference diagram", contentType: "diagram" }
];

const DOCUMENT_ACTIONS = [
  { label: "Improve", prompt: "Improve the document.", contentType: "general" },
  { label: "Simplify", prompt: "Simplify the document.", contentType: "general" },
  { label: "Worksheet", prompt: "Add a worksheet.", contentType: "worksheet" },
  { label: "Quiz", prompt: "Add a quiz.", contentType: "quiz" },
  { label: "Diagram", prompt: "Add a diagram.", contentType: "diagram" }
];

const SANITIZE_CONFIG = {
  ADD_TAGS: [
    "div",
    "span",
    "figure",
    "figcaption",
    "a",
    "table",
    "thead",
    "tbody",
    "tfoot",
    "tr",
    "th",
    "td",
    "caption",
    "colgroup",
    "col",
    "svg",
    "g",
    "rect",
    "circle",
    "ellipse",
    "line",
    "polygon",
    "polyline",
    "path",
    "text",
    "tspan",
    "defs",
    "marker",
    "img"
  ],
  ADD_ATTR: [
    "class",
    "href",
    "target",
    "rel",
    "src",
    "alt",
    "loading",
    "colspan",
    "rowspan",
    "scope",
    "viewBox",
    "width",
    "height",
    "fill",
    "stroke",
    "stroke-width",
    "stroke-linecap",
    "stroke-linejoin",
    "stroke-dasharray",
    "x",
    "y",
    "x1",
    "y1",
    "x2",
    "y2",
    "cx",
    "cy",
    "r",
    "rx",
    "ry",
    "points",
    "d",
    "transform",
    "text-anchor",
    "dominant-baseline",
    "font-size",
    "font-weight",
    "opacity",
    "marker-end",
    "marker-start",
    "id",
    "refX",
    "refY",
    "markerWidth",
    "markerHeight",
    "orient"
  ]
};

function sanitizeContentHtml(rawHtml = "") {
  if (!rawHtml) return "";
  return DOMPurify.sanitize(rawHtml, SANITIZE_CONFIG);
}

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

function loadInitialTabs(storageKey) {
  try {
    const saved = localStorage.getItem(storageKey);
    if (!saved) return [createEmptyTab(1)];
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed) || parsed.length === 0) return [createEmptyTab(1)];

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
            : typeof t.activeVersionIndex === "number" && t.activeVersionIndex >= 0
            ? Math.min(t.activeVersionIndex, migratedVersions.length - 1)
            : migratedVersions.length - 1,
        isOpen: t.isOpen !== false,
        updatedAt: t.updatedAt || Date.now()
      };
    });

    return normalized.some((t) => t.isOpen) ? normalized : [createEmptyTab(1)];
  } catch {
    return [createEmptyTab(1)];
  }
}

export default function TeacherContentChat() {
  const { classId } = useParams();
  const location = useLocation();
  const storageKey = `eduai_content_tabs_${classId || "default"}`;

  const [settings, setSettings] = useState(null);
  const [input, setInput] = useState("");
  const [tabs, setTabs] = useState(() => loadInitialTabs(storageKey));
  const [activeTabId, setActiveTabId] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      const parsed = saved ? JSON.parse(saved) : null;
      return Array.isArray(parsed) ? parsed.find((t) => t.isOpen)?.id || null : null;
    } catch {
      return null;
    }
  });
  const [loadingTabId, setLoadingTabId] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const viewBoxRef = useRef(null);
  const menuContainerRef = useRef(null);
  const composerInputRef = useRef(null);

  const openTabs = tabs.filter((t) => t.isOpen);
  const activeTab = openTabs.find((t) => t.id === activeTabId) || openTabs[0] || null;
  const isLoading = Boolean(activeTab && loadingTabId === activeTab.id);

  const versions = activeTab?.versions || [];
  const activeVersion =
    activeTab && activeTab.activeVersionIndex >= 0 && versions[activeTab.activeVersionIndex]
      ? versions[activeTab.activeVersionIndex]
      : null;

  useEffect(() => {
    resizeTextarea(composerInputRef.current, 140);
  }, [input, activeTab?.id]);

  useEffect(() => {
    const reopenTabId = location.state?.reopenTabId;
    if (!reopenTabId) return;

    setTabs((prev) => {
      if (!prev.some((t) => t.id === reopenTabId)) return prev;
      return prev.map((t) => {
        if (t.id !== reopenTabId) return t;
        const len = t.versions?.length || 0;
        const nextIdx =
          len === 0
            ? -1
            : typeof t.activeVersionIndex === "number" && t.activeVersionIndex >= 0
            ? Math.min(t.activeVersionIndex, len - 1)
            : len - 1;
        return { ...t, isOpen: true, activeVersionIndex: nextIdx };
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
    let cancelled = false;

    async function loadClassData() {
      try {
        await fetch(
          `https://eduai-api-iifp.onrender.com/class/info?classId=${encodeURIComponent(
            classId || ""
          )}`
        );
      } catch {
        // ignore non-critical class info error
      }

      try {
        const settingsRes = await fetch(
          `https://eduai-api-iifp.onrender.com/teacher/settings?classId=${encodeURIComponent(
            classId || ""
          )}`
        );
        if (settingsRes.ok && !cancelled) {
          setSettings(await settingsRes.json());
        }
      } catch {
        // ignore settings fetch error
      }
    }

    loadClassData();
    return () => {
      cancelled = true;
    };
  }, [classId]);

  useEffect(() => {
    if (viewBoxRef.current) viewBoxRef.current.scrollTop = 0;
  }, [activeTab?.id, activeTab?.activeVersionIndex]);

  useEffect(() => {
    function handleOutsideClick(event) {
      if (menuContainerRef.current && !menuContainerRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  function handleNewTab() {
    setTabs((prev) => {
      const nextTab = createEmptyTab(getNextTabNumber(prev.filter((t) => t.isOpen)));
      setActiveTabId(nextTab.id);
      return [...prev, nextTab];
    });
    setMenuOpen(false);
  }

  function handleCloseTab(e, tabId) {
    e.stopPropagation();
    setMenuOpen(false);
    setTabs((prev) => {
      const updated = prev.map((t) => (t.id === tabId ? { ...t, isOpen: false } : t));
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
    if (viewBoxRef.current) viewBoxRef.current.scrollTop = 0;
  }

  function handleAddVersionSlot() {
    if (!activeTab || isLoading) return;
    const draftVersion = {
      id: `ver-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: activeTab.title,
      prompt: "",
      html: activeVersion?.html || "",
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
    if (composerInputRef.current) composerInputRef.current.style.height = "auto";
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
          nextActiveIdx =
            versionIndex < t.activeVersionIndex
              ? t.activeVersionIndex - 1
              : Math.min(t.activeVersionIndex, nextVersions.length - 1);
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
    if (viewBoxRef.current) viewBoxRef.current.scrollTop = 0;
  }

  async function sendMessage(extraInstruction = null, explicitContentType = null) {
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
          return {
            ...t,
            versions: t.versions.map((v) => (v.id === versionId ? pendingVersion : v)),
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
      if (composerInputRef.current) composerInputRef.current.style.height = "auto";
    }

    try {
      const payload = {
        message: rawText,
        history: historyPayload,
        currentDocument: baseHtml,
        classId,
        behaviorSettings: settings
      };
      if (explicitContentType) {
        payload.contentType = explicitContentType;
      }

      const res = await fetch("https://eduai-api-iifp.onrender.com/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      const nextHtml = data.reply || "";

      setTabs((prev) =>
        prev.map((t) => {
          if (t.id !== targetTabId) return t;
          const resolvedHtml = nextHtml || baseHtml || "<p>No content returned.</p>";
          const newTitle = nextHtml ? extractDocumentTitle(nextHtml, t.title) : t.title;
          const updatedVersions = t.versions.map((v) =>
            v.id === versionId
              ? { ...v, title: newTitle, html: resolvedHtml, status: "done" }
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
          return {
            ...t,
            versions: t.versions.map((v) =>
              v.id === versionId
                ? {
                    ...v,
                    html: baseHtml || "<p>Could not reach EDUAI right now.</p>",
                    status: "error"
                  }
                : v
            )
          };
        })
      );
    } finally {
      setLoadingTabId(null);
    }
  }

  return (
    <div style={styles.workspaceInner}>
      <style>{`
        @keyframes eduaiDotBounce {
          0%, 80%, 100% { transform: translateY(0); opacity: 0.35; }
          40% { transform: translateY(-4px); opacity: 1; }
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
        .eduai-inline-prose {
          color: ${colors.textPrimary};
          font-size: 15.5px;
          line-height: 1.68;
          max-width: 820px;
          overflow-wrap: break-word;
          word-break: normal;
        }
        .eduai-inline-prose h1, .eduai-inline-prose h2 {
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
        .eduai-inline-prose p { margin: 0 0 12px; color: ${colors.textPrimary}; }
        .eduai-inline-prose ul, .eduai-inline-prose ol { margin: 0 0 14px; padding-left: 22px; }
        .eduai-inline-prose li { margin-bottom: 8px; }
        .eduai-inline-prose blockquote {
          margin: 14px 0;
          padding: 12px 16px;
          background-color: ${colors.bgElevated};
          border-left: 3px solid ${colors.textPrimary};
          border-radius: 0 ${spacing.radiusMd} ${spacing.radiusMd} 0;
          color: ${colors.textPrimary};
        }
        .eduai-print-scroll {
          padding-bottom: 96px !important;
        }
        .eduai-rubric-sheet {
          background-color: #ffffff;
          color: #111827;
          border: 1.5px solid #1f2937;
          border-radius: 6px;
          padding: 16px 18px;
          margin: 12px 0 20px;
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);
        }
        .eduai-rubric-header {
          text-align: center;
          border-bottom: 2px solid #111827;
          padding-bottom: 10px;
          margin-bottom: 12px;
        }
        .eduai-rubric-header h2 {
          margin: 0 0 4px;
          font-size: 18px;
          font-weight: 700;
          color: #111827;
          letter-spacing: -0.01em;
        }
        .eduai-rubric-meta {
          margin: 0;
          font-size: 12.5px;
          color: #374151;
        }
        .eduai-inline-prose table {
          width: 100%;
          border-collapse: collapse;
          margin: 0;
          font-size: 12px;
          line-height: 1.35;
          background-color: #ffffff;
          color: #111827;
          border: 1px solid #1f2937;
        }
        .eduai-inline-prose th,
        .eduai-inline-prose td {
          border: 1px solid #1f2937;
          padding: 6px 8px;
          text-align: left;
          vertical-align: top;
          color: #111827;
          word-break: normal;
          overflow-wrap: normal;
        }
        .eduai-inline-prose th:first-child,
        .eduai-inline-prose td:first-child {
          width: 19%;
          min-width: 130px;
          background-color: #f9fafb;
          font-weight: 600;
        }
        .eduai-inline-prose th {
          background-color: #f3f4f6;
          font-weight: 700;
        }
        .eduai-inline-prose td ul {
          list-style-type: disc;
          margin: 0;
          padding-left: 16px;
        }
        .eduai-inline-prose td li {
          margin-bottom: 3px;
        }
        .eduai-inline-prose td li:last-child {
          margin-bottom: 0;
        }
        .eduai-inline-prose tr {
          break-inside: avoid;
        }
        .eduai-reference-grid {
          display: flex;
          flex-wrap: wrap;
          gap: 14px;
          margin: 12px 0 18px;
        }
        .eduai-reference-card {
          margin: 0;
          max-width: 480px;
          background-color: ${colors.bgElevated};
          border: 1px solid ${colors.borderStrong};
          border-radius: 8px;
          padding: 10px 12px;
        }
        .eduai-reference-card img {
          display: block;
          max-width: 100%;
          max-height: 300px;
          width: auto;
          height: auto;
          object-fit: contain;
          margin: 0 0 8px;
          background-color: #ffffff;
          border: 1px solid #d1d5db;
          border-radius: 6px;
          padding: 6px;
        }
        .eduai-reference-caption {
          font-size: 13px;
          font-weight: 600;
          color: ${colors.textPrimary};
          margin-bottom: 4px;
        }
        .eduai-reference-source {
          margin: 0 !important;
          font-size: 12px !important;
          color: ${colors.textSecondary} !important;
        }
        .eduai-reference-source a {
          color: #60a5fa;
          text-decoration: underline;
        }
        .eduai-inline-prose img {
          display: block;
          max-width: 480px;
          max-height: 300px;
          width: auto;
          height: auto;
          object-fit: contain;
          margin: 12px 0;
          background-color: #ffffff;
          border: 1px solid #d1d5db;
          border-radius: 6px;
          padding: 6px;
        }
        .eduai-inline-prose svg {
          display: block;
          max-width: 100%;
          height: auto;
          margin: 16px 0;
          background-color: #ffffff;
          border: 1px solid #d1d5db;
          border-radius: 8px;
          padding: 8px;
        }
        @media print {
          @page { margin: 0.6in; }
          html, body, #root { height: auto !important; min-height: 0 !important; overflow: visible !important; background: #ffffff !important; }
          aside, nav, .eduai-no-print { display: none !important; }
          div { overflow: visible !important; height: auto !important; max-height: none !important; box-shadow: none !important; }
          .eduai-rubric-sheet {
            border: 1.5px solid #111111 !important;
            padding: 12px 14px !important;
            margin: 0 !important;
            background: #ffffff !important;
          }
          .eduai-rubric-header {
            border-bottom: 2px solid #111111 !important;
          }
          .eduai-inline-prose, .eduai-inline-prose h1, .eduai-inline-prose h2, .eduai-inline-prose h3, .eduai-inline-prose p, .eduai-inline-prose li, .eduai-inline-prose blockquote, .eduai-inline-prose th, .eduai-inline-prose td, .eduai-rubric-meta, .eduai-reference-caption, .eduai-reference-source {
            color: #111111 !important; background: transparent !important; max-width: 100% !important;
          }
          .eduai-inline-prose th { background-color: #f3f4f6 !important; }
          .eduai-inline-prose th:first-child, .eduai-inline-prose td:first-child { background-color: #f9fafb !important; }
          .eduai-inline-prose table, .eduai-inline-prose th, .eduai-inline-prose td {
            border: 1px solid #333333 !important;
          }
          .eduai-inline-prose blockquote { border-left-color: #111111 !important; }
          .eduai-inline-prose h2, .eduai-inline-prose h3, .eduai-inline-prose p, .eduai-inline-prose li, .eduai-inline-prose blockquote, .eduai-inline-prose tr, .eduai-inline-prose svg, .eduai-reference-card {
            break-inside: avoid;
          }
        }
      `}</style>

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
        <div style={{ display: "flex", alignItems: "center", gap: "6px", overflowX: "auto" }}>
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
                  border: `1px solid ${isCurrent ? colors.borderStrong : "transparent"}`,
                  color: isCurrent ? colors.textPrimary : colors.textSecondary,
                  fontSize: typography.bodySm,
                  fontWeight: isCurrent ? 600 : 400,
                  cursor: "pointer",
                  whiteSpace: "nowrap"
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
                border: `1px solid ${menuOpen ? colors.borderStrong : colors.borderSubtle}`,
                backgroundColor: menuOpen ? colors.bgHover : colors.bgElevated,
                color: colors.textPrimary,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer"
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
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
                    onClick={() => sendMessage(action.prompt, action.contentType)}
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
                  onClick={() => {
                    setMenuOpen(false);
                    window.print();
                  }}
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
                >
                  Export PDF
                </button>
              </div>
            )}
          </div>
        )}
      </div>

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
                  border: `1px solid ${isSelected ? "#60a5fa" : colors.borderSubtle}`,
                  borderRadius: spacing.radiusPill,
                  padding: "3px 10px",
                  fontSize: "12px",
                  fontWeight: isSelected ? 600 : 400,
                  cursor: "pointer",
                  maxWidth: "220px"
                }}
              >
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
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
                overflowWrap: "anywhere"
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
              <span style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                <span className="eduai-thinking-dot" />
                <span className="eduai-thinking-dot" />
                <span className="eduai-thinking-dot" />
              </span>
            </div>
          ) : (
            <div
              className="eduai-inline-prose"
              dangerouslySetInnerHTML={{
                __html: sanitizeContentHtml(activeVersion.html)
              }}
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
            {SUGGESTED_PROMPTS.map((item) => (
              <button
                key={item.label}
                type="button"
                style={styles.suggestionChip}
                onClick={() => sendMessage(item.prompt, item.contentType)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="eduai-no-print" style={styles.composerBox}>
        <textarea
          ref={composerInputRef}
          rows={1}
          style={styles.inputField}
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            resizeTextarea(e.target, 140);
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
              width="16"
              height="16"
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