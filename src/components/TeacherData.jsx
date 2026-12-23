// src/pages/teacherData.jsx
import { useEffect, useState, useCallback } from "react";
import { useParams } from "react-router-dom";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "../firebase";
import { appStyles as styles, colors } from "../styles/appStyles";

const EMPTY_METRICS = {
  topQuestions: [],
  topTopics: [],
  struggleTopics: [],
  hintUsageStats: [],
  totalInteractions: 0,
  blockedAttemptsCount: 0
};

function normalizeMetrics(raw) {
  if (!raw || typeof raw !== "object") return EMPTY_METRICS;

  return {
    topQuestions: Array.isArray(raw.topQuestions) ? raw.topQuestions : [],
    topTopics: Array.isArray(raw.topTopics) ? raw.topTopics : [],
    struggleTopics: Array.isArray(raw.struggleTopics) ? raw.struggleTopics : [],
    hintUsageStats: Array.isArray(raw.hintUsageStats) ? raw.hintUsageStats : [],
    totalInteractions: Number(raw.totalInteractions) || 0,
    blockedAttemptsCount: Number(raw.blockedAttemptsCount) || 0
  };
}

export default function TeacherData() {
  const { classId } = useParams();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);
  const [metrics, setMetrics] = useState(EMPTY_METRICS);

  useEffect(() => {
    let active = true;

    async function greetIfFirstTime() {
      if (!classId) return;

      try {
        const memRef = doc(db, "classes", classId);
        const memSnap = await getDoc(memRef);

        if (active && (!memSnap.exists() || !memSnap.data()?.firstTimeTeacherDataPanel)) {
          await setDoc(
            memRef,
            { firstTimeTeacherDataPanel: true },
            { merge: true }
          );
        }
      } catch (err) {
        console.error("First-time data panel flag error:", err);
      }
    }

    greetIfFirstTime();
    return () => {
      active = false;
    };
  }, [classId]);

  const fetchAnalytics = useCallback(
    async (isBackgroundPoll = false) => {
      if (!classId) return;

      if (!isBackgroundPoll) {
        setLoading(true);
      }
      setError("");

      try {
        const response = await fetch(
          `https://eduai-api-iifp.onrender.com/teacher/data?classId=${encodeURIComponent(
            classId
          )}`,
          { cache: "no-store" }
        );

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const data = await response.json();
        setMetrics(normalizeMetrics(data));
        setLastUpdated(new Date());
      } catch (err) {
        console.error("Telemetry Compilation Exception:", err);
        setError("Could not load live telemetry for this class.");
      } finally {
        if (!isBackgroundPoll) {
          setLoading(false);
        }
      }
    },
    [classId]
  );

  useEffect(() => {
    if (!classId) {
      setLoading(false);
      return;
    }

    setMetrics(EMPTY_METRICS);
    fetchAnalytics(false);

    const interval = setInterval(() => {
      fetchAnalytics(true);
    }, 15000);

    return () => clearInterval(interval);
  }, [classId, fetchAnalytics]);

  if (!classId) {
    return (
      <div style={styles.workspaceInner}>
        <p style={styles.pageSubtitle}>Invalid class route.</p>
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
          {lastUpdated
            ? ` • Updated ${lastUpdated.toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit"
              })}`
            : ""}
        </p>
        {error && (
          <p style={{ ...styles.pageSubtitle, color: colors.statusBad, marginTop: "6px" }}>
            {error}
          </p>
        )}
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
                      width: `${Math.min((Number(h.count) || 0) * 2, 100)}%`,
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