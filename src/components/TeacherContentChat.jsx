import React, { useEffect, useRef, useState } from "react";
import DOMPurify from "dompurify";
import { API_BASE_URL } from "../api/config";
import { getAuthToken } from "../utils/authToken";

const CONTENT_TYPE_LABELS = {
  lesson: "Lesson Plan",
  quiz: "Quiz",
  worksheet: "Worksheet",
  rubric: "Rubric",
  diagram: "Visual Diagram",
  general: "Document"
};

const QUICK_PROMPTS = [
  { label: "Lesson Plan", prompt: "Create a 45-minute lesson plan on " },
  { label: "Quiz", prompt: "Create a 10-question multiple choice quiz on " },
  { label: "Worksheet", prompt: "Create a practice worksheet with answer key on " },
  { label: "Rubric", prompt: "Create a grading rubric for " },
  { label: "Generate a Visual", prompt: "Generate a custom classroom visual of " }
];

const SANITIZE_CONFIG = {
  ALLOWED_TAGS: [
    "h1",
    "h2",
    "h3",
    "h4",
    "p",
    "ul",
    "ol",
    "li",
    "strong",
    "em",
    "b",
    "i",
    "u",
    "br",
    "hr",
    "table",
    "thead",
    "tbody",
    "tr",
    "th",
    "td",
    "blockquote",
    "code",
    "pre",
    "span",
    "div",
    "figure",
    "figcaption",
    "img",
    "a"
  ],
  ALLOWED_ATTR: [
    "class",
    "style",
    "colspan",
    "rowspan",
    "src",
    "alt",
    "href",
    "target",
    "rel"
  ],
  ALLOW_DATA_ATTR: false
};

function sanitizeContentHtml(rawHtml = "") {
  return DOMPurify.sanitize(String(rawHtml || ""), SANITIZE_CONFIG);
}

function getDocTitle(doc, fallbackIndex = 1) {
  const explicit = String(doc?.title || "").trim();
  if (explicit) return explicit;
  const firstPrompt = String(doc?.prompt || "").trim();
  if (firstPrompt) return firstPrompt.slice(0, 46);
  const label = CONTENT_TYPE_LABELS[doc?.contentType] || "Document";
  return `${label} ${fallbackIndex}`;
}

function getLatestVersion(doc) {
  if (!doc || !Array.isArray(doc.versions) || doc.versions.length === 0) {
    return null;
  }
  return doc.versions[doc.versions.length - 1];
}

function buildRecentChatItem(doc, classId, fallbackIndex = 1) {
  const latest = getLatestVersion(doc);
  return {
    id: doc.id,
    classId: doc.classId || classId || "default",
    title: getDocTitle(doc, fallbackIndex),
    contentType: latest?.contentType || doc.contentType || "general",
    updatedAt: latest?.createdAt || doc.updatedAt || doc.createdAt || Date.now(),
    versionCount: Array.isArray(doc.versions) ? doc.versions.length : 1
  };
}

function createVersionEntry({
  id,
  prompt = "",
  label = "",
  html = "",
  contentType = "general",
  mode = "document",
  teacherMessage = ""
}) {
  const cleanPrompt = String(prompt || "").trim();
  const cleanLabel =
    String(label || "").trim() ||
    (cleanPrompt ? cleanPrompt.slice(0, 28) : "Version");
  return {
    id: id || `ver_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    label: cleanLabel,
    prompt: cleanPrompt,
    html: String(html || ""),
    contentType: contentType || "general",
    mode: mode || "document",
    teacherMessage: teacherMessage || cleanPrompt,
    createdAt: Date.now()
  };
}

function createDocumentRecord({
  id,
  classId,
  title = "",
  prompt = "",
  html = "",
  contentType = "general",
  mode = "document",
  teacherMessage = "",
  initialLabel = "v1"
}) {
  const now = Date.now();
  const cleanPrompt = String(prompt || "").trim();
  const firstVersion = createVersionEntry({
    id: `ver_${now}_1`,
    prompt: cleanPrompt,
    label: initialLabel,
    html,
    contentType,
    mode,
    teacherMessage: teacherMessage || cleanPrompt
  });

  return {
    id: id || `doc_${now}_${Math.random().toString(36).slice(2, 7)}`,
    classId: classId || "default",
    title:
      String(title || "").trim() ||
      (cleanPrompt
        ? cleanPrompt.slice(0, 46)
        : CONTENT_TYPE_LABELS[contentType] || "Untitled Document"),
    prompt: cleanPrompt,
    contentType: contentType || "general",
    createdAt: now,
    updatedAt: now,
    versions: [firstVersion],
    activeVersionId: firstVersion.id
  };
}

function extractHistoryFromDoc(doc) {
  if (!doc || !Array.isArray(doc.versions)) return [];
  const items = [];
  for (const v of doc.versions) {
    if (v.teacherMessage) {
      items.push({ role: "teacher", text: v.teacherMessage });
    }
    if (v.html) {
      const plain = String(v.html)
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 500);
      if (plain) {
        items.push({ role: "assistant", text: plain });
      }
    }
  }
  return items.slice(-6);
}

export default function TeacherContentChat({
  classId = "",
  className = "",
  behaviorSettings = null,
  onSelectRecentChat = null,
  externalSelectedChatId = null,
  onRecentChatsChange = null
}) {
  const [documents, setDocuments] = useState([]);
  const [activeDocId, setActiveDocId] = useState(null);
  const [input, setInput] = useState("");
  const [selectedContentType, setSelectedContentType] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [statusNotice, setStatusNotice] = useState("");
  const [creatingVersionSlot, setCreatingVersionSlot] = useState(false);

  const storageKey = `eduai_content_studio_v2_${classId || "default"}`;
  const recentStorageKey = `eduai_recent_chats_v1_${classId || "default"}`;
  const hydratedRef = useRef(false);
  const menuRef = useRef(null);
  const inputRef = useRef(null);
  const bottomRef = useRef(null);

  const activeDoc =
    documents.find((d) => d.id === activeDocId) || documents[0] || null;

  const activeVersion =
    activeDoc?.versions?.find((v) => v.id === activeDoc.activeVersionId) ||
    getLatestVersion(activeDoc) ||
    null;

  const syncRecentChats = (docsList) => {
    const recentList = [...docsList]
      .sort(
        (a, b) =>
          (getLatestVersion(b)?.createdAt || b.updatedAt || b.createdAt || 0) -
          (getLatestVersion(a)?.createdAt || a.updatedAt || a.createdAt || 0)
      )
      .slice(0, 12)
      .map((doc, idx) => buildRecentChatItem(doc, classId, idx + 1));

    try {
      localStorage.setItem(recentStorageKey, JSON.stringify(recentList));
    } catch {
      // ignore storage errors
    }

    if (typeof onRecentChatsChange === "function") {
      onRecentChatsChange(recentList);
    }
  };

  useEffect(() => {
    hydratedRef.current = false;
    setError("");
    setStatusNotice("");
    setMenuOpen(false);
    setCreatingVersionSlot(false);

    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setDocuments(parsed);
          setActiveDocId(parsed[0].id);
          syncRecentChats(parsed);
          hydratedRef.current = true;
          return;
        }
      }
    } catch {
      // ignore malformed storage
    }

    setDocuments([]);
    setActiveDocId(null);
    syncRecentChats([]);
    hydratedRef.current = true;
  }, [storageKey]);

  useEffect(() => {
    if (!hydratedRef.current) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(documents));
    } catch {
      // ignore quota errors
    }
    syncRecentChats(documents);
  }, [documents, storageKey]);

  useEffect(() => {
    if (!externalSelectedChatId) return;
    const target = documents.find((d) => d.id === externalSelectedChatId);
    if (target) {
      setActiveDocId(target.id);
      setCreatingVersionSlot(false);
      setError("");
    }
  }, [externalSelectedChatId, documents]);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutsideClick = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [menuOpen]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [activeDoc?.id, activeVersion?.id, loading]);

  const showNotice = (msg) => {
    setStatusNotice(msg);
    setTimeout(() => {
      setStatusNotice((prev) => (prev === msg ? "" : prev));
    }, 2600);
  };

  const handleCreateNewTab = () => {
    setCreatingVersionSlot(false);
    setError("");
    setInput("");
    setSelectedContentType("");

    const emptyDoc = createDocumentRecord({
      classId,
      title: `New Draft ${documents.length + 1}`,
      prompt: "",
      html: "",
      contentType: selectedContentType || "general",
      mode: "document",
      initialLabel: "v1"
    });

    setDocuments((prev) => [emptyDoc, ...prev]);
    setActiveDocId(emptyDoc.id);
    setTimeout(() => inputRef.current?.focus(), 40);
  };

  const handleCloseTab = (e, docId) => {
    e.stopPropagation();
    setCreatingVersionSlot(false);
    setError("");

    setDocuments((prev) => {
      const remaining = prev.filter((d) => d.id !== docId);
      if (activeDocId === docId) {
        setActiveDocId(remaining[0]?.id || null);
      }
      return remaining;
    });
  };

  const handleAddVersionSlot = () => {
    if (!activeDoc) {
      handleCreateNewTab();
      return;
    }
    setCreatingVersionSlot(true);
    setError("");
    setInput("");
    showNotice(
      `Ready for Version ${(activeDoc.versions?.length || 1) + 1} — enter a prompt or refinement below.`
    );
    setTimeout(() => inputRef.current?.focus(), 40);
  };

  const handleSelectVersion = (versionId) => {
    if (!activeDoc) return;
    setCreatingVersionSlot(false);
    setError("");
    setDocuments((prev) =>
      prev.map((doc) =>
        doc.id === activeDoc.id ? { ...doc, activeVersionId: versionId } : doc
      )
    );
  };

  const runGeneration = async ({
    promptText,
    overrideContentType = "",
    forceNewDocument = false,
    versionLabelOverride = ""
  }) => {
    const trimmed = String(promptText || "").trim();
    if (!trimmed || loading) return;

    setLoading(true);
    setError("");
    setMenuOpen(false);

    const effectiveType = overrideContentType || selectedContentType || "";
    const targetDoc = !forceNewDocument && activeDoc ? activeDoc : null;
    const isFirstPromptInEmptyTab =
      Boolean(targetDoc) &&
      Array.isArray(targetDoc.versions) &&
      targetDoc.versions.length === 1 &&
      !targetDoc.versions[0].html &&
      !targetDoc.versions[0].prompt;

    const currentDocHtml =
      targetDoc && !creatingVersionSlot && !isFirstPromptInEmptyTab
        ? activeVersion?.html || ""
        : "";

    const historyPayload = targetDoc ? extractHistoryFromDoc(targetDoc) : [];

    try {
      const token = await getAuthToken();
      const res = await fetch(`${API_BASE_URL}/api/teacher/content-chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          message: trimmed,
          currentDocument: currentDocHtml,
          history: historyPayload,
          contentType: effectiveType,
          classId,
          behaviorSettings
        })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          data?.error || data?.message || "Failed to generate classroom content."
        );
      }

      const generatedHtml = String(data?.html || data?.response || "").trim();
      const resolvedType =
        data?.contentType || effectiveType || targetDoc?.contentType || "general";
      const mode = data?.mode || "document";

      if (!generatedHtml) {
        throw new Error("No content was returned by the server.");
      }

      if (targetDoc && isFirstPromptInEmptyTab && !creatingVersionSlot) {
        const updatedFirstVer = createVersionEntry({
          id: targetDoc.versions[0].id,
          prompt: trimmed,
          label: versionLabelOverride || "v1",
          html: generatedHtml,
          contentType: resolvedType,
          mode,
          teacherMessage: trimmed
        });

        setDocuments((prev) =>
          prev.map((d) =>
            d.id === targetDoc.id
              ? {
                  ...d,
                  title: trimmed.slice(0, 46),
                  prompt: trimmed,
                  contentType: resolvedType,
                  updatedAt: Date.now(),
                  versions: [updatedFirstVer],
                  activeVersionId: updatedFirstVer.id
                }
              : d
          )
        );
      } else if (targetDoc) {
        const nextIndex = (targetDoc.versions?.length || 0) + 1;
        const newVer = createVersionEntry({
          prompt: trimmed,
          label: versionLabelOverride || `v${nextIndex}`,
          html: generatedHtml,
          contentType: resolvedType,
          mode,
          teacherMessage: trimmed
        });

        setDocuments((prev) =>
          prev.map((d) =>
            d.id === targetDoc.id
              ? {
                  ...d,
                  contentType: resolvedType,
                  updatedAt: Date.now(),
                  versions: [...(d.versions || []), newVer],
                  activeVersionId: newVer.id
                }
              : d
          )
        );
      } else {
        const created = createDocumentRecord({
          classId,
          title: trimmed.slice(0, 46),
          prompt: trimmed,
          html: generatedHtml,
          contentType: resolvedType,
          mode,
          teacherMessage: trimmed,
          initialLabel: versionLabelOverride || "v1"
        });

        setDocuments((prev) => [created, ...prev]);
        setActiveDocId(created.id);
      }

      setCreatingVersionSlot(false);
      setInput("");
      if (typeof onSelectRecentChat === "function" && targetDoc?.id) {
        onSelectRecentChat(targetDoc.id);
      }
    } catch (err) {
      setError(err?.message || "Something went wrong generating content.");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    runGeneration({ promptText: input });
  };

  const handleQuickPromptClick = (qp) => {
    setSelectedContentType(qp.label === "Generate a Visual" ? "diagram" : "");
    setInput(qp.prompt);
    setTimeout(() => inputRef.current?.focus(), 30);
  };

  const handleMenuAction = async (actionType) => {
    setMenuOpen(false);
    const currentHtml = activeVersion?.html || "";
    const topicHint =
      activeDoc?.title || activeVersion?.prompt || "this classroom topic";

    if (actionType === "copy") {
      if (!currentHtml) {
        showNotice("Nothing to copy yet.");
        return;
      }
      const plainText = currentHtml
        .replace(/<\/(h1|h2|h3|h4|p|li|tr)>/gi, "\n")
        .replace(/<\/(th|td)>/gi, " | ")
        .replace(/<[^>]+>/g, "")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
      try {
        await navigator.clipboard.writeText(plainText);
        showNotice("Copied document text to clipboard.");
      } catch {
        showNotice("Could not copy automatically in this browser.");
      }
      return;
    }

    if (actionType === "print") {
      if (!currentHtml) {
        showNotice("Generate a document first before exporting.");
        return;
      }
      window.print();
      return;
    }

    if (actionType === "simplify") {
      if (!currentHtml) {
        showNotice("Generate a draft first to simplify it.");
        return;
      }
      await runGeneration({
        promptText:
          "Simplify the language, shorten explanations, and make this document easier for students to read while keeping key concepts.",
        versionLabelOverride: "Simplified"
      });
      return;
    }

    if (actionType === "quiz") {
      await runGeneration({
        promptText: currentHtml
          ? "Add a short 5-question check-for-understanding quiz with an answer key based on this document."
          : `Create a 5-question quiz with an answer key on ${topicHint}.`,
        overrideContentType: "quiz",
        versionLabelOverride: "+ Quiz"
      });
      return;
    }

    if (actionType === "visual") {
      await runGeneration({
        promptText: `Generate a custom classroom visual of ${topicHint}`,
        overrideContentType: "diagram",
        forceNewDocument: true,
        versionLabelOverride: "Visual"
      });
    }
  };

  const sanitizedHtml = sanitizeContentHtml(activeVersion?.html || "");

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        minHeight: "520px",
        position: "relative",
        color: "#f3f4f6"
      }}
    >
      <style>{`
        .eduai-doc-surface h1,
        .eduai-doc-surface h2,
        .eduai-doc-surface h3,
        .eduai-doc-surface h4 {
          color: #ffffff;
          margin-top: 1.1em;
          margin-bottom: 0.45em;
          line-height: 1.3;
        }
        .eduai-doc-surface h2 {
          font-size: 1.3rem;
          border-bottom: 1px solid rgba(255,255,255,0.12);
          padding-bottom: 0.3rem;
        }
        .eduai-doc-surface p,
        .eduai-doc-surface li {
          color: #e5e7eb;
          line-height: 1.6;
        }
        .eduai-doc-surface ul,
        .eduai-doc-surface ol {
          padding-left: 1.4rem;
          margin: 0.4rem 0 0.8rem;
        }
        .eduai-doc-surface table {
          width: 100%;
          border-collapse: collapse;
          margin: 0.85rem 0 1rem;
          background: rgba(15, 23, 42, 0.55);
        }
        .eduai-doc-surface th,
        .eduai-doc-surface td {
          border: 1px solid rgba(148, 163, 184, 0.28);
          padding: 0.55rem 0.7rem;
          text-align: left;
          vertical-align: top;
          color: #f1f5f9;
        }
        .eduai-doc-surface th {
          background: rgba(59, 130, 246, 0.2);
          font-weight: 600;
        }
        .eduai-reference-card {
          margin: 0.9rem 0;
          padding: 0.85rem;
          border-radius: 12px;
          border: 1px solid rgba(148, 163, 184, 0.25);
          background: rgba(15, 23, 42, 0.65);
          max-width: 680px;
        }
        .eduai-reference-card img {
          display: block;
          max-width: 100%;
          width: 100%;
          height: auto;
          border-radius: 8px;
          background: #ffffff;
        }
        .eduai-reference-caption {
          margin-top: 0.55rem;
          font-weight: 600;
          color: #f8fafc;
        }
        .eduai-reference-source {
          margin-top: 0.25rem;
          font-size: 0.82rem;
          color: #94a3b8;
        }
        .eduai-print-scroll {
          padding-bottom: 156px !important;
        }
        @media print {
          body * {
            visibility: hidden !important;
          }
          .eduai-print-root,
          .eduai-print-root * {
            visibility: visible !important;
          }
          .eduai-print-root {
            position: static !important;
            width: 100% !important;
            background: #ffffff !important;
            color: #111827 !important;
          }
          .eduai-no-print {
            display: none !important;
          }
          .eduai-print-scroll {
            overflow: visible !important;
            height: auto !important;
            max-height: none !important;
            padding-bottom: 0 !important;
          }
          .eduai-doc-surface,
          .eduai-doc-surface h1,
          .eduai-doc-surface h2,
          .eduai-doc-surface h3,
          .eduai-doc-surface h4,
          .eduai-doc-surface p,
          .eduai-doc-surface li,
          .eduai-doc-surface th,
          .eduai-doc-surface td,
          .eduai-reference-caption,
          .eduai-reference-source {
            color: #111827 !important;
            background: transparent !important;
            border-color: #cbd5e1 !important;
          }
        }
      `}</style>

      <div
        className="eduai-no-print"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "8px",
          padding: "8px 4px 10px",
          borderBottom: "1px solid rgba(255,255,255,0.08)"
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "6px",
            overflowX: "auto",
            flex: 1,
            paddingBottom: "2px"
          }}
        >
          {documents.map((doc, idx) => {
            const isSelected = activeDoc?.id === doc.id;
            return (
              <div
                key={doc.id}
                onClick={() => {
                  setActiveDocId(doc.id);
                  setCreatingVersionSlot(false);
                  setError("");
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setActiveDocId(doc.id);
                    setCreatingVersionSlot(false);
                  }
                }}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "6px 10px",
                  borderRadius: "999px",
                  fontSize: "0.82rem",
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  background: isSelected
                    ? "rgba(59, 130, 246, 0.28)"
                    : "rgba(255, 255, 255, 0.06)",
                  border: isSelected
                    ? "1px solid rgba(96, 165, 250, 0.7)"
                    : "1px solid rgba(255, 255, 255, 0.1)",
                  color: isSelected ? "#eff6ff" : "#cbd5e1"
                }}
              >
                <span>{getDocTitle(doc, idx + 1)}</span>
                <button
                  type="button"
                  onClick={(e) => handleCloseTab(e, doc.id)}
                  title="Close tab"
                  aria-label="Close tab"
                  style={{
                    background: "transparent",
                    border: "none",
                    color: "inherit",
                    cursor: "pointer",
                    padding: "0 2px",
                    fontSize: "0.85rem",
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
            onClick={handleCreateNewTab}
            title="New document tab"
            aria-label="New document tab"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: "28px",
              height: "28px",
              borderRadius: "999px",
              border: "1px solid rgba(255,255,255,0.16)",
              background: "rgba(255,255,255,0.06)",
              color: "#f8fafc",
              cursor: "pointer",
              fontSize: "1rem",
              flexShrink: 0
            }}
          >
            +
          </button>
        </div>

        <div ref={menuRef} style={{ position: "relative", flexShrink: 0 }}>
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label="Document actions"
            title="Document actions"
            style={{
              width: "32px",
              height: "32px",
              borderRadius: "8px",
              border: "1px solid rgba(255,255,255,0.14)",
              background: "rgba(255,255,255,0.06)",
              color: "#f8fafc",
              cursor: "pointer",
              fontSize: "1.1rem",
              display: "flex",
              alignItems: "center",
              justifyContent: "center"
            }}
          >
            ⋮
          </button>

          {menuOpen && (
            <div
              style={{
                position: "absolute",
                right: 0,
                top: "38px",
                minWidth: "190px",
                background: "#111827",
                border: "1px solid rgba(148, 163, 184, 0.25)",
                borderRadius: "10px",
                padding: "6px",
                zIndex: 30,
                boxShadow: "0 12px 28px rgba(0,0,0,0.45)"
              }}
            >
              {[
                { key: "simplify", label: "Simplify" },
                { key: "quiz", label: "Add a Quiz" },
                { key: "visual", label: "Generate Visual" },
                { key: "copy", label: "Copy Text" },
                { key: "print", label: "Export / Print PDF" }
              ].map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handleMenuAction(item.key)}
                  style={{
                    display: "block",
                    width: "100%",
                    textAlign: "left",
                    padding: "8px 10px",
                    borderRadius: "7px",
                    border: "none",
                    background: "transparent",
                    color: "#f3f4f6",
                    fontSize: "0.86rem",
                    cursor: "pointer"
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {activeDoc && (
        <div
          className="eduai-no-print"
          style={{
            display: "flex",
            alignItems: "center",
            gap: "6px",
            flexWrap: "wrap",
            padding: "8px 4px",
            borderBottom: "1px solid rgba(255,255,255,0.06)"
          }}
        >
          <span
            style={{
              fontSize: "0.75rem",
              color: "#94a3b8",
              marginRight: "4px"
            }}
          >
            Versions:
          </span>

          {(activeDoc.versions || []).map((ver, index) => {
            const isCurrentVer =
              !creatingVersionSlot && activeVersion?.id === ver.id;
            return (
              <button
                key={ver.id}
                type="button"
                onClick={() => handleSelectVersion(ver.id)}
                style={{
                  padding: "4px 10px",
                  borderRadius: "999px",
                  fontSize: "0.78rem",
                  cursor: "pointer",
                  border: isCurrentVer
                    ? "1px solid #60a5fa"
                    : "1px solid rgba(255,255,255,0.14)",
                  background: isCurrentVer
                    ? "rgba(37, 99, 235, 0.35)"
                    : "rgba(255,255,255,0.05)",
                  color: isCurrentVer ? "#ffffff" : "#cbd5e1"
                }}
              >
                {ver.label || `v${index + 1}`}
              </button>
            );
          })}

          <button
            type="button"
            onClick={handleAddVersionSlot}
            title="Add new version"
            style={{
              padding: "4px 9px",
              borderRadius: "999px",
              fontSize: "0.78rem",
              cursor: "pointer",
              border: creatingVersionSlot
                ? "1px solid #34d399"
                : "1px dashed rgba(148, 163, 184, 0.45)",
              background: creatingVersionSlot
                ? "rgba(16, 185, 129, 0.2)"
                : "transparent",
              color: creatingVersionSlot ? "#a7f3d0" : "#e2e8f0"
            }}
          >
            + Version
          </button>
        </div>
      )}

      {statusNotice && (
        <div
          className="eduai-no-print"
          style={{
            margin: "8px 4px 0",
            padding: "6px 10px",
            borderRadius: "8px",
            fontSize: "0.8rem",
            background: "rgba(59, 130, 246, 0.15)",
            border: "1px solid rgba(96, 165, 250, 0.35)",
            color: "#dbeafe"
          }}
        >
          {statusNotice}
        </div>
      )}

      {error && (
        <div
          className="eduai-no-print"
          style={{
            margin: "8px 4px 0",
            padding: "8px 12px",
            borderRadius: "8px",
            fontSize: "0.85rem",
            background: "rgba(239, 68, 68, 0.16)",
            border: "1px solid rgba(248, 113, 113, 0.45)",
            color: "#fecaca"
          }}
        >
          {error}
        </div>
      )}

      <div
        className="eduai-print-root eduai-print-scroll"
        style={{
          flex: 1,
          overflowY: "auto",
          padding: "12px 6px 156px"
        }}
      >
        {!activeDoc || (!sanitizedHtml && !creatingVersionSlot) ? (
          <div
            style={{
              padding: "24px 12px",
              color: "#cbd5e1",
              maxWidth: "720px"
            }}
          >
            <h3 style={{ color: "#ffffff", marginTop: 0 }}>
              Content Studio{className ? ` — ${className}` : ""}
            </h3>
            <p style={{ color: "#94a3b8", lineHeight: 1.55 }}>
              Create lesson plans, quizzes, worksheets, rubrics, or custom
              classroom visuals. Each prompt creates a version you can iterate on
              or compare.
            </p>
            <div
              className="eduai-no-print"
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "8px",
                marginTop: "14px"
              }}
            >
              {QUICK_PROMPTS.map((qp) => (
                <button
                  key={qp.label}
                  type="button"
                  onClick={() => handleQuickPromptClick(qp)}
                  style={{
                    padding: "7px 12px",
                    borderRadius: "999px",
                    border: "1px solid rgba(148, 163, 184, 0.3)",
                    background: "rgba(255, 255, 255, 0.06)",
                    color: "#f8fafc",
                    fontSize: "0.82rem",
                    cursor: "pointer"
                  }}
                >
                  {qp.label}
                </button>
              ))}
            </div>
          </div>
        ) : creatingVersionSlot ? (
          <div
            style={{
              padding: "18px 12px",
              borderRadius: "10px",
              border: "1px dashed rgba(52, 211, 153, 0.45)",
              background: "rgba(16, 185, 129, 0.07)",
              color: "#d1fae5"
            }}
          >
            <strong>
              New Version Slot ({(activeDoc.versions?.length || 1) + 1})
            </strong>
            <p style={{ margin: "6px 0 0", color: "#a7f3d0", fontSize: "0.9rem" }}>
              Type a prompt or revision instruction below to generate this version.
            </p>
          </div>
        ) : (
          <div>
            {activeVersion?.prompt && (
              <div
                className="eduai-no-print"
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  marginBottom: "10px"
                }}
              >
                <div
                  style={{
                    maxWidth: "80%",
                    padding: "8px 12px",
                    borderRadius: "12px",
                    background: "rgba(255, 255, 255, 0.08)",
                    border: "1px solid rgba(255, 255, 255, 0.12)",
                    color: "#f1f5f9",
                    fontSize: "0.88rem"
                  }}
                >
                  {activeVersion.prompt}
                </div>
              </div>
            )}

            <div
              className="eduai-doc-surface"
              dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
            />
          </div>
        )}

        {loading && (
          <div
            className="eduai-no-print"
            style={{
              marginTop: "14px",
              padding: "10px 14px",
              borderRadius: "10px",
              background: "rgba(59, 130, 246, 0.14)",
              border: "1px solid rgba(96, 165, 250, 0.3)",
              color: "#bfdbfe",
              fontSize: "0.88rem"
            }}
          >
            Generating classroom content...
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={handleSubmit}
        className="eduai-no-print"
        style={{
          position: "sticky",
          bottom: 0,
          display: "flex",
          alignItems: "center",
          gap: "8px",
          padding: "10px 8px",
          background: "rgba(11, 15, 25, 0.94)",
          backdropFilter: "blur(8px)",
          borderTop: "1px solid rgba(255, 255, 255, 0.1)"
        }}
      >
        <select
          value={selectedContentType}
          onChange={(e) => setSelectedContentType(e.target.value)}
          aria-label="Content type"
          style={{
            padding: "9px 10px",
            borderRadius: "10px",
            border: "1px solid rgba(255, 255, 255, 0.16)",
            background: "#111827",
            color: "#f8fafc",
            fontSize: "0.82rem"
          }}
        >
          <option value="">Auto Type</option>
          <option value="lesson">Lesson</option>
          <option value="quiz">Quiz</option>
          <option value="worksheet">Worksheet</option>
          <option value="rubric">Rubric</option>
          <option value="diagram">Visual</option>
        </select>

        <input
          ref={inputRef}
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Describe the lesson, quiz, rubric, worksheet, or visual..."
          disabled={loading}
          style={{
            flex: 1,
            padding: "10px 14px",
            borderRadius: "999px",
            border: "1px solid rgba(255, 255, 255, 0.18)",
            background: "rgba(255, 255, 255, 0.06)",
            color: "#ffffff",
            fontSize: "0.9rem",
            outline: "none"
          }}
        />

        <button
          type="submit"
          disabled={loading || !input.trim()}
          aria-label="Send prompt"
          style={{
            width: "38px",
            height: "38px",
            borderRadius: "999px",
            border: "none",
            background:
              loading || !input.trim()
                ? "rgba(148, 163, 184, 0.25)"
                : "#3b82f6",
            color: "#ffffff",
            cursor: loading || !input.trim() ? "not-allowed" : "pointer",
            fontSize: "1rem",
            fontWeight: 700,
            flexShrink: 0
          }}
        >
          ↑
        </button>
      </form>
    </div>
  );
}