import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "../firebase";
import { appStyles as styles, colors } from "../styles/appStyles";

export default function TeacherData() {
  const { classId } = useParams();

  const [loading, setLoading] = useState(true);
  const [metrics, setMetrics] = useState({
    topQuestions: [],
    topTopics: [],
    struggleTopics: [],
    hintUsageStats: [],
    totalInteractions: 0,
    blockedAttemptsCount: 0
  });

  useEffect(() => {
    async function greetIfFirstTime() {
      if (!classId) return;

      const memRef = doc(db, "classes", classId);
      const memSnap = await getDoc(memRef);

      if (!memSnap.exists() || !memSnap.data().firstTimeTeacherDataPanel) {
        await setDoc(
          memRef,
          { firstTimeTeacherDataPanel: true },
          { merge: true }
        );

        alert(
          `Welcome to the EDUAI Data Panel for class "${classId}"!\n\nThis dashboard analyzes student activity logs and converts them into actionable insights for this specific class.`
        );
      }
    }

    greetIfFirstTime();
  }, [classId]);

  useEffect(() => {
    let interval;

    async function fetchAnalytics() {
      try {
        if (!classId) return;

        const response = await fetch(
          `https://eduai-api-iifp.onrender.com/teacher/data?classId=${classId}`
        );

        const data = await response.json();
        setMetrics(data);
      } catch (err) {
        console.error("Telemetry Compilation Exception:", err);
      } finally {
        setLoading(false);
      }
    }

    fetchAnalytics();

    interval = setInterval(fetchAnalytics, 15000);

    return () => clearInterval(interval);
  }, [classId]);

  if (!classId) {
    return (
      <div style={styles.workspaceInner}>
        <p style={styles.pageSubtitle}>Invalid class route.</p>
      </div>
    );
  }

  if (loading && metrics.totalInteractions === 0) {
    return (
      <div style={styles.workspaceInner}>
        <p style={styles.pageSubtitle}>
          Backend offline — analytics cannot load.
        </p>
      </div>
    );
  }

  if (loading) {
    return (
      <div style={styles.workspaceInner}>
        <p style={styles.pageSubtitle}>
          Compiling student diagnostic data arrays and computing focus metrics...
        </p>
      </div>
    );
  }

  return (
    <div style={styles.workspaceInner}>
      <div style={styles.pageHeader}>
        <h1 style={styles.pageTitle}>Analytics — {classId}</h1>
        <p style={styles.pageSubtitle}>
          Analytics for student interactions and AI usage.
        </p>
      </div>

      <div style={styles.statsRow}>
        <div style={styles.statCard}>
          <div style={styles.statLabel}>Total Activity Cycles</div>
          <div style={styles.statValue}>{metrics.totalInteractions}</div>
        </div>

        <div style={styles.statCard}>
          <div style={styles.statLabel}>Safety Interventions</div>
          <div
            style={{
              ...styles.statValue,
              color:
                metrics.blockedAttemptsCount > 0
                  ? colors.statusBad
                  : colors.statusGood
            }}
          >
            {metrics.blockedAttemptsCount}
          </div>
        </div>

        <div style={styles.statCard}>
          <div style={styles.statLabel}>Restricted Block Attempts</div>
          <div
            style={{
              ...styles.statValue,
              color:
                metrics.blockedAttemptsCount > 0
                  ? colors.statusBad
                  : colors.textSecondary
            }}
          >
            {metrics.blockedAttemptsCount} Caught
          </div>
        </div>
      </div>

      <div style={styles.panelSection}>
        <h2 style={styles.panelHeading}>Frequent Student Questions</h2>
        <div style={styles.panelCard}>
          {metrics.topQuestions.length === 0 ? (
            <p style={{ ...styles.pageSubtitle, color: colors.textMuted }}>
              Insufficient message telemetry collected.
            </p>
          ) : (
            metrics.topQuestions.map((q, i) => (
              <div key={i} style={{ marginBottom: "8px" }}>
                “{q}”
              </div>
            ))
          )}
        </div>
      </div>

      <div style={styles.panelSection}>
        <h2 style={styles.panelHeading}>High-Comprehension Subject Hubs</h2>
        <div style={styles.panelCard}>
          {metrics.topTopics.length === 0 ? (
            <p style={{ ...styles.pageSubtitle, color: colors.textMuted }}>
              Insufficient concept logs processed.
            </p>
          ) : (
            metrics.topTopics.map((t, i) => (
              <div key={i} style={{ marginBottom: "8px" }}>
                {t}
              </div>
            ))
          )}
        </div>
      </div>

      <div style={styles.panelSection}>
        <h2 style={styles.panelHeading}>Identified Learning Gaps</h2>
        <div style={styles.panelCard}>
          {metrics.struggleTopics.length === 0 ? (
            <p style={{ ...styles.pageSubtitle, color: colors.statusGood }}>
              No learning bottlenecks detected.
            </p>
          ) : (
            metrics.struggleTopics.map((s, i) => (
              <div
                key={i}
                style={{ marginBottom: "8px", color: colors.statusBad }}
              >
                {s}
              </div>
            ))
          )}
        </div>
      </div>

      <div style={styles.panelSection}>
        <h2 style={styles.panelHeading}>Tutor Help Path Distributions</h2>
        <div style={styles.panelCard}>
          {metrics.hintUsageStats.length === 0 ? (
            <p style={{ ...styles.pageSubtitle, color: colors.textMuted }}>
              No scaffolding vectors logged.
            </p>
          ) : (
            metrics.hintUsageStats.map((h, i) => (
              <div key={i} style={{ marginBottom: "12px" }}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: "13px"
                  }}
                >
                  <span>{h.element}</span>
                  <span style={{ color: colors.textSecondary }}>
                    {h.count} requests
                  </span>
                </div>

                <div
                  style={{
                    height: "8px",
                    backgroundColor: colors.bgWorkspace,
                    marginTop: "6px",
                    borderRadius: "9999px",
                    overflow: "hidden"
                  }}
                >
                  <div
                    style={{
                      height: "8px",
                      backgroundColor: colors.accentPrimary,
                      width: `${Math.min(h.count * 2, 100)}%`,
                      borderRadius: "9999px"
                    }}
                  />
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}