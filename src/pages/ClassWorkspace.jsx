import { Outlet, useParams, Link, useLocation } from "react-router-dom";
import { appStyles as styles, colors } from "../styles/appStyles";

export default function ClassWorkspace() {
  const { classId } = useParams();
  const location = useLocation();

  const navItems = [
    {
      label: "Content Studio",
      to: `/teacher/class/${classId}/content`,
      match: "/content"
    },
    {
      label: "AI Controls",
      to: `/teacher/class/${classId}/control`,
      match: "/control"
    },
    {
      label: "Analytics",
      to: `/teacher/class/${classId}/data`,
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
          {classId && <span style={styles.classBadge}>{classId}</span>}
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
        <Outlet />
      </main>
    </div>
  );
}