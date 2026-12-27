// src/pages/TeacherData.jsx
import { useEffect, useState, useCallback } from "react";
import { useParams } from "react-router-dom";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "../firebase";
import { appStyles as styles, colors } from "../styles/appStyles";

const EMPTY_METRICS = {
  topQuestions: [],
  topTopics: [],
  struggleTopics: [],
  recentBlockedPrompts: [],
  hintUsageStats: [],
  totalInteractions: 0,
  blockedAttemptsCount: 0
};

function normalizeMetrics(raw) {
  if (!raw || typeof raw !== "object") return EMPTY_METRICS;

  return {
    topQuestions: Array.isArray(raw.topQuestions)
      ? raw.topQuestions.map((item) =>
          typeof item === "string"
            ? { text: item, count: 1 }
            : { text: item?.text || "", count: Number(item?.count) || 1 }
        )
      : [],
    topTopics: Array.isArray(raw.topTopics)
      ? raw.topTopics.map((item) =>
          typeof item === "string"
            ? { topic: item, count: 1 }
            : { topic: item?.topic || "", count: Number(item?.count) || 1 }
        )
      : [],
    struggleTopics: Array.isArray(raw.struggleTopics)
      ? raw.struggleTopics.map((item) =>
          typeof item === "string"
            ? { topic: item, count: 1 }
            : { topic: item?.topic || "", count: Number(item?.count) || 1 }
        )
      : [],
    recentBlockedPrompts: Array.isArray(raw.recentBlockedPrompts)
      ? raw.recentBlockedPrompts
      : [],
    hintUsageStats: Array.isArray(raw.hintUsageStats)
      ? raw.hintUsageStats
      : [],
    totalInteractions: Number(raw.totalInteractions) || 0,
    blockedAttemptsCount: Number(raw.blockedAttemptsCount) || 0
  };
}

export default function TeacherData() {
  const { classId } = useParams();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [syncedFlash, setSyncedFlash] = useState(false);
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
    async (mode = "initial") => {
      if (!classId) return;

      if (mode === "initial") {
        setLoading(true);
      } else {
        setRefreshing(true);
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
        setSyncedFlash(true);
        setTimeout(() => setSyncedFlash(false), 1500);
      } catch (err) {
        console.error("Telemetry Compilation Exception:", err);
        setError("Could not load live telemetry for this class.");
      } finally {
        setLoading(false);
        setRefreshing(false);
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
    fetchAnalytics("initial");

    const interval = setInterval(() => {
      fetchAnalytics("poll");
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
      <div
        style={{
          ...styles.pageHeader,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: "16px",
          flexWrap: "wrap"
        }}
      >
        <div>
          <h1 style={styles.pageTitle}>Analytics — {classId}</h1>
          <p style={styles.pageSubtitle}>
            Live telemetry for student interactions and AI safety controls.
            {lastUpdated
              ? ` • Updated ${lastUpdated.toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit"
                })}`
              : ""}
            {syncedFlash ? " • Synced" : ""}
          </p>
          {error && (
            <p style={{ ...styles.pageSubtitle, color: colors.statusBad, marginTop: "6px" }}>
              {error}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => fetchAnalytics("manual")}
          disabled={refreshing}
          style={{
            background: colors.bgElevated || "#181a20",
            color: colors.textPrimary || "#ffffff",
            border: `1px solid ${colors.borderSubtle || "#2a2e39"}`,
            borderRadius: "8px",
            padding: "8px 14px",
            fontSize: "13px",
            fontWeight: "500",
            cursor: refreshing ? "default" : "pointer"
          }}
        >
          {refreshing ? "Refreshing..." : "Refresh Now"}
        </button>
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
        <h2 style={styles.panelHeading}>Top Student Questions</h2>
        <div style={styles.panelCard}>
          {metrics.topQuestions.length === 0 ? (
            <p style={{ ...styles.pageSubtitle, color: colors.textMuted }}>
              No recurring student questions logged yet.
            </p>
          ) : (
            metrics.topQuestions.map((q, i) => (
              <div
                key={i}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "12px",
                  marginBottom: "8px"
                }}
              >
                <span style={{ overflowWrap: "anywhere", wordBreak: "break-word" }}>
                  “{q.text}”
                </span>
                <span style={{ color: colors.textSecondary, fontSize: "13px", flexShrink: 0 }}>
                  {q.count} {q.count === 1 ? "ask" : "asks"}
                </span>
              </div>
            ))
          )}
        </div>
      </div>

      <div style={styles.panelSection}>
        <h2 style={styles.panelHeading}>Blocked & Off-Topic Attempts</h2>
        <div style={styles.panelCard}>
          {metrics.recentBlockedPrompts.length === 0 ? (
            <p style={{ ...styles.pageSubtitle, color: colors.statusGood }}>
              No blocked or restricted prompts logged for this class.
            </p>
          ) : (
            metrics.recentBlockedPrompts.map((b, i) => (
              <div
                key={i}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "12px",
                  marginBottom: "8px",
                  color: colors.statusBad
                }}
              >
                <span style={{ overflowWrap: "anywhere", wordBreak: "break-word" }}>
                  “{b.prompt}”
                </span>
                <span style={{ color: colors.textSecondary, fontSize: "13px", flexShrink: 0 }}>
                  {b.count} {b.count === 1 ? "attempt" : "attempts"}
                </span>
              </div>
            ))
          )}
        </div>
      </div>

      <div style={styles.panelSection}>
        <h2 style={styles.panelHeading}>Active Curriculum Topics</h2>
        <div style={styles.panelCard}>
          {metrics.topTopics.length === 0 ? (
            <p style={{ ...styles.pageSubtitle, color: colors.textMuted }}>
              No curriculum topics logged yet.
            </p>
          ) : (
            metrics.topTopics.map((t, i) => (
              <div
                key={i}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "12px",
                  marginBottom: "8px"
                }}
              >
                <span style={{ overflowWrap: "anywhere", wordBreak: "break-word" }}>
                  {t.topic}
                </span>
                <span style={{ color: colors.textSecondary, fontSize: "13px", flexShrink: 0 }}>
                  {t.count} {t.count === 1 ? "interaction" : "interactions"}
                </span>
              </div>
            ))
          )}
        </div>
      </div>

      <div style={styles.panelSection}>
        <h2 style={styles.panelHeading}>Confusion & Struggle Signals</h2>
        <div style={styles.panelCard}>
          {metrics.struggleTopics.length === 0 ? (
            <p style={{ ...styles.pageSubtitle, color: colors.statusGood }}>
              No confusion or frustration signals detected.
            </p>
          ) : (
            metrics.struggleTopics.map((s, i) => (
              <div
                key={i}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "12px",
                  marginBottom: "8px",
                  color: colors.statusBad
                }}
              >
                <span style={{ overflowWrap: "anywhere", wordBreak: "break-word" }}>
                  {s.topic}
                </span>
                <span style={{ fontSize: "13px", flexShrink: 0 }}>
                  {s.count} {s.count === 1 ? "flag" : "flags"}
                </span>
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