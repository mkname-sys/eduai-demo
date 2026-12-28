// ClassWorkspace.jsx
import { useEffect, useState, useCallback } from "react";
import { Outlet, useParams, Link, useLocation, useNavigate } from "react-router-dom";
import { collection, getDocs } from "firebase/firestore";
import { db } from "../firebase";
import { appStyles as styles, colors } from "../styles/appStyles";

const FALLBACK_DEMO_CLASSES = [
  { id: "period1_science", name: "Science - Period 1" },
  { id: "period2_math", name: "Math - Period 2" },
  { id: "period3_digital_imaging", name: "Digital Imaging - Period 3" }
];

function formatClassDisplayName(raw = "") {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "Untitled Class";

  const lower = trimmed.toLowerCase();
  if (lower === "period1_science") return "Science - Period 1";
  if (lower === "period2_math") return "Math - Period 2";
  if (lower === "period3_digital_imaging") return "Digital Imaging - Period 3";

  // If the value looks like a slug/raw ID with underscores, format it cleanly
  if (/^[a-z0-9]+(?:_[a-z0-9]+)+$/i.test(trimmed)) {
    return trimmed
      .split("_")
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");
  }

  return trimmed;
}

function readSavedChatSessions(classId) {
  const storageKey = `eduai_content_tabs_${classId || "default"}`;
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    return parsed
      .filter((t) => t && Array.isArray(t.versions) && t.versions.length > 0)
      .map((t) => {
        const versionsCount = t.versions.length;
        const firstPrompt = t.versions[0]?.prompt || "";
        return {
          id: t.id,
          title: t.title || firstPrompt || "Untitled Draft",
          versionsCount,
          updatedAt: t.updatedAt || 0
        };
      })
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  } catch {
    return [];
  }
}

export default function ClassWorkspace() {
  const { classId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();

  const [classOptions, setClassOptions] = useState(FALLBACK_DEMO_CLASSES);
  const [recentChats, setRecentChats] = useState([]);

  const activeClassId = classId || FALLBACK_DEMO_CLASSES[0].id;
  const activeReopenTabId = location.state?.reopenTabId || null;

  const tabSuffixMatch = location.pathname.match(/\/(content|control|data)(?:\/.*)?$/);
  const currentTab = tabSuffixMatch ? `/${tabSuffixMatch[1]}` : "/control";

  const refreshRecentChats = useCallback(() => {
    setRecentChats(readSavedChatSessions(activeClassId));
  }, [activeClassId]);

  useEffect(() => {
    refreshRecentChats();
    window.addEventListener("eduai-tabs-updated", refreshRecentChats);
    window.addEventListener("storage", refreshRecentChats);
    return () => {
      window.removeEventListener("eduai-tabs-updated", refreshRecentChats);
      window.removeEventListener("storage", refreshRecentChats);
    };
  }, [refreshRecentChats]);

  useEffect(() => {
    let active = true;

    async function fetchClasses() {
      try {
        const snap = await getDocs(collection(db, "classes"));
        if (!active) return;

        const mapById = new Map();

        for (const item of FALLBACK_DEMO_CLASSES) {
          mapById.set(item.id, item);
        }

        snap.docs.forEach((docSnap) => {
          const data = docSnap.data() || {};
          mapById.set(docSnap.id, {
            id: docSnap.id,
            name: formatClassDisplayName(data.name || docSnap.id)
          });
        });

        if (activeClassId && !mapById.has(activeClassId)) {
          mapById.set(activeClassId, {
            id: activeClassId,
            name: formatClassDisplayName(activeClassId)
          });
        }

        setClassOptions(Array.from(mapById.values()));
      } catch (err) {
        console.warn("Using fallback class list in workspace:", err);
        if (!active) return;
        const mapById = new Map(FALLBACK_DEMO_CLASSES.map((c) => [c.id, c]));
        if (activeClassId && !mapById.has(activeClassId)) {
          mapById.set(activeClassId, {
            id: activeClassId,
            name: formatClassDisplayName(activeClassId)
          });
        }
        setClassOptions(Array.from(mapById.values()));
      }
    }

    fetchClasses();
    return () => {
      active = false;
    };
  }, [activeClassId]);

  const handleClassChange = (e) => {
    const nextClassId = e.target.value;
    if (!nextClassId || nextClassId === activeClassId) return;
    navigate(`/teacher/class/${nextClassId}${currentTab}`);
  };

  // Always jumps straight to Content Studio regardless of whether user is on /control or /data
  const handleOpenChatSession = (session) => {
    navigate(`/teacher/class/${activeClassId}/content`, {
      state: { reopenTabId: session.id, reopenedAt: Date.now() }
    });
  };

  const handleDeleteChatSession = (e, sessionId) => {
    e.stopPropagation();
    const storageKey = `eduai_content_tabs_${activeClassId || "default"}`;

    try {
      const raw = localStorage.getItem(storageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      const remaining = Array.isArray(parsed)
        ? parsed.filter((t) => t.id !== sessionId)
        : [];

      localStorage.setItem(storageKey, JSON.stringify(remaining));
      window.dispatchEvent(
        new CustomEvent("eduai-tab-deleted", { detail: { deletedTabId: sessionId } })
      );
      window.dispatchEvent(new Event("eduai-tabs-updated"));
      setRecentChats(readSavedChatSessions(activeClassId));
    } catch {
      // ignore storage write errors
    }

    if (activeReopenTabId === sessionId) {
      navigate(`/teacher/class/${activeClassId}/content`, {
        replace: true,
        state: {}
      });
    }
  };

  const navItems = [
    {
      label: "Content Studio",
      to: `/teacher/class/${activeClassId}/content`,
      match: "/content"
    },
    {
      label: "AI Controls",
      to: `/teacher/class/${activeClassId}/control`,
      match: "/control"
    },
    {
      label: "Analytics",
      to: `/teacher/class/${activeClassId}/data`,
      match: "/data"
    }
  ];

  return (
    <div style={styles.shell}>
      <aside style={styles.sidebar}>
        <div>
          <h2 style={styles.brandTitle}>EDUAI Teacher</h2>

          <label
            htmlFor="workspace-class-select"
            style={{
              display: "block",
              fontSize: "11px",
              color: colors.textMuted,
              marginTop: "8px",
              marginBottom: "4px",
              textTransform: "uppercase",
              letterSpacing: "0.04em"
            }}
          >
            Active Class
          </label>

          <select
            id="workspace-class-select"
            value={activeClassId}
            onChange={handleClassChange}
            style={{
              ...styles.classBadge,
              width: "100%",
              cursor: "pointer",
              backgroundColor: colors.surfaceElevated || colors.surface,
              color: colors.textPrimary,
              border: `1px solid ${colors.border || "#333"}`,
              borderRadius: "6px",
              padding: "6px 8px",
              outline: "none"
            }}
          >
            {classOptions.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.name}
              </option>
            ))}
          </select>
        </div>

        <nav style={styles.navList}>
          {navItems.map((item) => {
            const isActive = location.pathname.includes(item.match);
            return (
              <Link
                key={item.to}
                to={item.to}
                style={{
                  ...styles.navItem,
                  ...(isActive ? styles.navItemActive : {}),
                  color: isActive ? colors.textPrimary : colors.textSecondary
                }}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div style={styles.historySection}>
          <div style={styles.sectionLabel}>Recent Chats</div>
          {recentChats.length === 0 ? (
            <div
              style={{
                ...styles.historyItem,
                color: colors.textMuted,
                cursor: "default"
              }}
            >
              No saved chats yet
            </div>
          ) : (
            recentChats.map((session) => {
              const isSelected = activeReopenTabId === session.id;
              return (
                <div
                  key={session.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleOpenChatSession(session)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleOpenChatSession(session);
                    }
                  }}
                  style={{
                    ...styles.historyItem,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "8px",
                    ...(isSelected ? styles.navItemActive : {}),
                    color: isSelected ? colors.textPrimary : colors.textSecondary
                  }}
                >
                  <span
                    style={{
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                      flex: 1
                    }}
                  >
                    {session.title}
                  </span>

                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                      flexShrink: 0
                    }}
                  >
                    {session.versionsCount > 0 && (
                      <span
                        style={{
                          fontSize: "11px",
                          color: colors.textMuted
                        }}
                      >
                        {session.versionsCount}
                      </span>
                    )}
                    <button
                      type="button"
                      aria-label={`Delete ${session.title}`}
                      onClick={(e) => handleDeleteChatSession(e, session.id)}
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
                  </span>
                </div>
              );
            })
          )}
        </div>
      </aside>

      <main style={styles.workspaceScroll}>
        <Outlet key={activeClassId} />
      </main>
    </div>
  );
}