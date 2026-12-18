// ClassWorkspace.jsx
import { useEffect, useState } from "react";
import { Outlet, useParams, Link, useLocation, useNavigate } from "react-router-dom";
import { collection, getDocs } from "firebase/firestore";
import { db } from "../firebase";
import { appStyles as styles, colors } from "../styles/appStyles";

const FALLBACK_DEMO_CLASSES = [
  { id: "period1_science", name: "Science - Period 1" },
  { id: "period2_math", name: "Math - Period 2" },
  { id: "period3_digital_imaging", name: "Digital Imaging - Period 3" }
];

export default function ClassWorkspace() {
  const { classId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();

  const [classOptions, setClassOptions] = useState(FALLBACK_DEMO_CLASSES);

  const activeClassId = classId || FALLBACK_DEMO_CLASSES[0].id;

  const tabSuffixMatch = location.pathname.match(/\/(content|control|data)(?:\/.*)?$/);
  const currentTab = tabSuffixMatch ? `/${tabSuffixMatch[1]}` : "/control";

  useEffect(() => {
    let active = true;

    async function fetchClasses() {
      try {
        const snap = await getDocs(collection(db, "classes"));
        if (!active) return;

        const mapById = new Map();

        // Seed all 3 demo classes first so they always appear
        for (const item of FALLBACK_DEMO_CLASSES) {
          mapById.set(item.id, item);
        }

        // Merge real Firestore class documents without duplicates
        snap.docs.forEach((docSnap) => {
          const data = docSnap.data() || {};
          mapById.set(docSnap.id, {
            id: docSnap.id,
            name: data.name || docSnap.id
          });
        });

        // Ensure current route classId is always selectable
        if (activeClassId && !mapById.has(activeClassId)) {
          mapById.set(activeClassId, {
            id: activeClassId,
            name: activeClassId
          });
        }

        setClassOptions(Array.from(mapById.values()));
      } catch (err) {
        console.warn("Using fallback class list in workspace:", err);
        if (!active) return;
        const mapById = new Map(FALLBACK_DEMO_CLASSES.map((c) => [c.id, c]));
        if (activeClassId && !mapById.has(activeClassId)) {
          mapById.set(activeClassId, { id: activeClassId, name: activeClassId });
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

  const recentWork = [
    "Photosynthesis Quiz",
    "Cell Worksheet",
    "Biology Notes"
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
                {cls.name} ({cls.id})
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
          <div style={styles.sectionLabel}>Recent Work</div>
          {recentWork.map((title) => (
            <div
              key={title}
              style={styles.historyItem}
              onClick={() => {}}
            >
              {title}
            </div>
          ))}
        </div>
      </aside>

      <main style={styles.workspaceScroll}>
        <Outlet key={activeClassId} />
      </main>
    </div>
  );
}