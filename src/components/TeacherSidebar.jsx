// TeacherSidebar.jsx
import { Link, useParams, useLocation } from "react-router-dom";
import { appStyles as styles, colors } from "../styles/appStyles";

export default function TeacherSidebar() {
  const { classId, id } = useParams();
  const activeClassId = classId || id;
  const location = useLocation();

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
        {activeClassId && (
          <span style={styles.classBadge}>{activeClassId}</span>
        )}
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