// TeacherSidebar.jsx
import { useEffect, useState } from "react";
import { Link, useParams, useLocation } from "react-router-dom";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../firebase";
import { appStyles as styles, colors } from "../styles/appStyles";

function formatClassLabel(classId = "") {
  if (!classId) return "";
  const lower = classId.toLowerCase();
  if (lower.includes("science")) return "Science - Period 1";
  if (lower.includes("math")) return "Math - Period 2";
  if (lower.includes("digital_imaging") || lower.includes("imaging")) {
    return "Digital Imaging - Period 3";
  }
  return classId
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function TeacherSidebar() {
  const { classId, id } = useParams();
  const activeClassId = classId || id;
  const location = useLocation();
  const [className, setClassName] = useState("");

  useEffect(() => {
    let active = true;
    if (!activeClassId) {
      setClassName("");
      return;
    }

    getDoc(doc(db, "classes", activeClassId))
      .then((snap) => {
        if (!active) return;
        setClassName(
          snap.exists() && snap.data()?.name
            ? snap.data().name
            : formatClassLabel(activeClassId)
        );
      })
      .catch(() => {
        if (active) setClassName(formatClassLabel(activeClassId));
      });

    return () => {
      active = false;
    };
  }, [activeClassId]);

  const links = [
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
    <aside style={styles.sidebar}>
      <div>
        <h2 style={styles.brandTitle}>EDUAI Teacher</h2>
        {className && <span style={styles.classBadge}>{className}</span>}
      </div>

      <nav style={styles.navList}>
        {links.map((item) => {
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
    </aside>
  );
}