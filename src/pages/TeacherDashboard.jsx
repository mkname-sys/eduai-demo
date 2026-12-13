import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { collection, query, where, getDocs } from "firebase/firestore";
import { db, auth } from "../firebase";
import { appStyles as styles, colors } from "../styles/appStyles";

export default function TeacherDashboard() {
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadClasses() {
      try {
        const user = auth.currentUser;
        if (!user) return;

        const q = query(
          collection(db, "classes"),
          where("teacherId", "==", user.uid)
        );

        const snapshot = await getDocs(q);
        const classList = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data()
        }));

        setClasses(classList);
      } catch (err) {
        console.error("TeacherDashboard class load error:", err);
      } finally {
        setLoading(false);
      }
    }

    loadClasses();
  }, []);

  return (
    <div style={styles.workspaceScroll}>
      <div style={styles.workspaceInner}>
        <div style={styles.pageHeader}>
          <h1 style={styles.pageTitle}>Teacher Dashboard</h1>
          <p style={styles.pageSubtitle}>
            Select a class to open your AI teaching tools.
          </p>
        </div>

        {loading ? (
          <p style={styles.pageSubtitle}>Loading your dashboard...</p>
        ) : classes.length === 0 ? (
          <p style={{ ...styles.pageSubtitle, color: colors.textMuted }}>
            You have no classes assigned yet.
          </p>
        ) : (
          <div style={styles.statsRow}>
            {classes.map((cls) => (
              <Link
                key={cls.id}
                to={`/teacher/class/${cls.id}/content`}
                style={{
                  ...styles.statCard,
                  textDecoration: "none",
                  color: colors.textPrimary
                }}
              >
                <div style={{ ...styles.panelHeading, marginBottom: "8px" }}>
                  {cls.name}
                </div>
                <div style={styles.statLabel}>Subject: {cls.subject}</div>
                <div style={styles.statLabel}>Grade: {cls.grade}</div>
                <div style={{ ...styles.statLabel, marginBottom: 0 }}>
                  Period: {cls.period}
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}