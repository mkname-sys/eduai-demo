// src/components/TeacherControlPanel.jsx
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "../firebase";
import { appStyles as styles, colors, spacing, typography } from "../styles/appStyles";

const DEFAULT_SETTINGS = {
  tone: "friendly",
  strictness: "medium",
  teachingStyle: "step-by-step",
  simplicity: "high-school",
  blockedTopics: [],
  customRules: []
};

const TONE_OPTIONS = ["friendly", "neutral", "strict"];
const STRICTNESS_OPTIONS = ["low", "medium", "high"];
const TEACHING_STYLE_OPTIONS = ["step-by-step", "socratic", "lecture"];
const SIMPLICITY_OPTIONS = ["elementary", "middle-school", "high-school"];

function normalizeStringArray(val) {
  if (!Array.isArray(val)) return [];
  return [...new Set(val.map((item) => String(item || "").trim()).filter(Boolean))];
}

export default function TeacherControlPanel() {
  const { classId } = useParams();
  const activeClassId = classId || "period1_science";

  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [newBlockedTopic, setNewBlockedTopic] = useState("");
  const [newRule, setNewRule] = useState("");

  useEffect(() => {
    let active = true;

    async function loadSettings() {
      setLoading(true);
      setStatusMessage("");

      try {
        const snap = await getDoc(doc(db, "classes", activeClassId));
        if (!active) return;

        if (snap.exists() && snap.data()?.settings) {
          const s = snap.data().settings;
          setSettings({
            tone: TONE_OPTIONS.includes(s.tone) ? s.tone : DEFAULT_SETTINGS.tone,
            strictness: STRICTNESS_OPTIONS.includes(s.strictness)
              ? s.strictness
              : DEFAULT_SETTINGS.strictness,
            teachingStyle: TEACHING_STYLE_OPTIONS.includes(s.teachingStyle)
              ? s.teachingStyle
              : DEFAULT_SETTINGS.teachingStyle,
            simplicity: SIMPLICITY_OPTIONS.includes(s.simplicity)
              ? s.simplicity
              : DEFAULT_SETTINGS.simplicity,
            blockedTopics: normalizeStringArray(s.blockedTopics),
            customRules: normalizeStringArray(s.customRules)
          });
        } else {
          setSettings(DEFAULT_SETTINGS);
        }
      } catch (err) {
        console.error("Failed to load class settings:", err);
        if (active) {
          setSettings(DEFAULT_SETTINGS);
          setStatusMessage("Could not load saved settings from Firestore; showing defaults.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadSettings();
    return () => {
      active = false;
    };
  }, [activeClassId]);

  function handleAddBlockedTopic(e) {
    e.preventDefault();
    const clean = newBlockedTopic.trim().toLowerCase();
    if (!clean) return;

    setSettings((prev) => ({
      ...prev,
      blockedTopics: normalizeStringArray([...prev.blockedTopics, clean])
    }));
    setNewBlockedTopic("");
    setStatusMessage("");
  }

  function handleRemoveBlockedTopic(topicToRemove) {
    setSettings((prev) => ({
      ...prev,
      blockedTopics: prev.blockedTopics.filter((t) => t !== topicToRemove)
    }));
    setStatusMessage("");
  }

  function handleAddRule(e) {
    e.preventDefault();
    const clean = newRule.trim();
    if (!clean) return;

    setSettings((prev) => ({
      ...prev,
      customRules: normalizeStringArray([...prev.customRules, clean])
    }));
    setNewRule("");
    setStatusMessage("");
  }

  function handleRemoveRule(ruleToRemove) {
    setSettings((prev) => ({
      ...prev,
      customRules: prev.customRules.filter((r) => r !== ruleToRemove)
    }));
    setStatusMessage("");
  }

  async function handleSaveSettings() {
    setSaving(true);
    setStatusMessage("");

    const payload = {
      tone: settings.tone,
      strictness: settings.strictness,
      teachingStyle: settings.teachingStyle,
      simplicity: settings.simplicity,
      blockedTopics: normalizeStringArray(settings.blockedTopics),
      customRules: normalizeStringArray(settings.customRules)
    };

    try {
      await setDoc(
        doc(db, "classes", activeClassId),
        { settings: payload, updatedAt: new Date().toISOString() },
        { merge: true }
      );

      // Best-effort sync to backend if endpoint exists
      try {
        await fetch("https://eduai-api-iifp.onrender.com/teacher/settings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ classId: activeClassId, settings: payload })
        });
      } catch {
        // Ignore optional backend sync failure when Firestore succeeded
      }

      setSettings(payload);
      setStatusMessage("Saved classroom AI settings.");
    } catch (err) {
      console.error("Failed to save class settings:", err);
      setStatusMessage("Error saving settings. Check Firestore permissions and try again.");
    } finally {
      setSaving(false);
    }
  }

  function handleResetDefaults() {
    setSettings(DEFAULT_SETTINGS);
    setStatusMessage("Reset to default settings (click Save Settings to apply).");
  }

  if (loading) {
    return (
      <div style={styles.workspaceInner}>
        <p style={styles.pageSubtitle}>Loading AI Controls for {activeClassId}...</p>
      </div>
    );
  }

  const selectStyle = {
    backgroundColor: colors.bgElevated || colors.surface,
    color: colors.textPrimary,
    border: `1px solid ${colors.borderStrong || colors.border || "#444"}`,
    borderRadius: spacing.radiusMd || "8px",
    padding: "10px 12px",
    fontSize: typography.bodySm || "14px",
    width: "100%",
    outline: "none"
  };

  const inputStyle = {
    ...selectStyle,
    flex: 1
  };

  const tagStyle = {
    display: "inline-flex",
    alignItems: "center",
    gap: "8px",
    padding: "6px 10px",
    borderRadius: spacing.radiusPill || "999px",
    backgroundColor: colors.bgElevated || "#222",
    border: `1px solid ${colors.borderSubtle || "#333"}`,
    color: colors.textPrimary,
    fontSize: "13px"
  };

  return (
    <div style={styles.workspaceInner}>
      <div style={styles.pageHeader}>
        <h1 style={styles.pageTitle}>AI Controls</h1>
        <p style={styles.pageSubtitle}>
          Configure how EDUAI tutors students in <strong>{activeClassId}</strong>.
        </p>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: "14px",
          marginBottom: "22px"
        }}
      >
        <div>
          <label
            htmlFor="ai-tone-select"
            style={{ display: "block", marginBottom: "6px", fontSize: "13px", color: colors.textSecondary }}
          >
            Tone
          </label>
          <select
            id="ai-tone-select"
            value={settings.tone}
            onChange={(e) => setSettings((p) => ({ ...p, tone: e.target.value }))}
            style={selectStyle}
          >
            {TONE_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="ai-strictness-select"
            style={{ display: "block", marginBottom: "6px", fontSize: "13px", color: colors.textSecondary }}
          >
            Strictness
          </label>
          <select
            id="ai-strictness-select"
            value={settings.strictness}
            onChange={(e) => setSettings((p) => ({ ...p, strictness: e.target.value }))}
            style={selectStyle}
          >
            {STRICTNESS_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="ai-style-select"
            style={{ display: "block", marginBottom: "6px", fontSize: "13px", color: colors.textSecondary }}
          >
            Teaching Style
          </label>
          <select
            id="ai-style-select"
            value={settings.teachingStyle}
            onChange={(e) => setSettings((p) => ({ ...p, teachingStyle: e.target.value }))}
            style={selectStyle}
          >
            {TEACHING_STYLE_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="ai-simplicity-select"
            style={{ display: "block", marginBottom: "6px", fontSize: "13px", color: colors.textSecondary }}
          >
            Reading Level
          </label>
          <select
            id="ai-simplicity-select"
            value={settings.simplicity}
            onChange={(e) => setSettings((p) => ({ ...p, simplicity: e.target.value }))}
            style={selectStyle}
          >
            {SIMPLICITY_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Blocked Topics */}
      <div style={{ marginBottom: "22px" }}>
        <h3 style={{ ...styles.panelHeading, marginBottom: "8px" }}>Blocked Topics</h3>
        <form onSubmit={handleAddBlockedTopic} style={{ display: "flex", gap: "8px", marginBottom: "10px" }}>
          <input
            type="text"
            value={newBlockedTopic}
            onChange={(e) => setNewBlockedTopic(e.target.value)}
            placeholder="Add a blocked topic (e.g., politics, answers)"
            style={inputStyle}
          />
          <button
            type="submit"
            style={{
              padding: "10px 14px",
              borderRadius: spacing.radiusMd || "8px",
              border: `1px solid ${colors.borderStrong || "#444"}`,
              backgroundColor: colors.bgElevated || "#222",
              color: colors.textPrimary,
              cursor: "pointer"
            }}
          >
            Add
          </button>
        </form>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
          {settings.blockedTopics.length === 0 ? (
            <span style={{ fontSize: "13px", color: colors.textMuted }}>No blocked topics set.</span>
          ) : (
            settings.blockedTopics.map((topic) => (
              <span key={topic} style={tagStyle}>
                <span>{topic}</span>
                <button
                  type="button"
                  aria-label={`Remove blocked topic ${topic}`}
                  onClick={() => handleRemoveBlockedTopic(topic)}
                  style={{
                    background: "transparent",
                    border: "none",
                    color: colors.textMuted,
                    cursor: "pointer",
                    fontSize: "14px",
                    lineHeight: 1
                  }}
                >
                  ×
                </button>
              </span>
            ))
          )}
        </div>
      </div>

      {/* Custom Rules */}
      <div style={{ marginBottom: "24px" }}>
        <h3 style={{ ...styles.panelHeading, marginBottom: "8px" }}>Custom Classroom Rules</h3>
        <form onSubmit={handleAddRule} style={{ display: "flex", gap: "8px", marginBottom: "10px" }}>
          <input
            type="text"
            value={newRule}
            onChange={(e) => setNewRule(e.target.value)}
            placeholder="Add a custom rule (e.g., Always end with a check-for-understanding question)"
            style={inputStyle}
          />
          <button
            type="submit"
            style={{
              padding: "10px 14px",
              borderRadius: spacing.radiusMd || "8px",
              border: `1px solid ${colors.borderStrong || "#444"}`,
              backgroundColor: colors.bgElevated || "#222",
              color: colors.textPrimary,
              cursor: "pointer"
            }}
          >
            Add
          </button>
        </form>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
          {settings.customRules.length === 0 ? (
            <span style={{ fontSize: "13px", color: colors.textMuted }}>No custom rules set.</span>
          ) : (
            settings.customRules.map((rule) => (
              <span key={rule} style={tagStyle}>
                <span>{rule}</span>
                <button
                  type="button"
                  aria-label={`Remove rule ${rule}`}
                  onClick={() => handleRemoveRule(rule)}
                  style={{
                    background: "transparent",
                    border: "none",
                    color: colors.textMuted,
                    cursor: "pointer",
                    fontSize: "14px",
                    lineHeight: 1
                  }}
                >
                  ×
                </button>
              </span>
            ))
          )}
        </div>
      </div>

      {/* Actions */}
      <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
        <button
          type="button"
          onClick={handleSaveSettings}
          disabled={saving}
          style={{
            padding: "10px 18px",
            borderRadius: spacing.radiusMd || "8px",
            border: "1px solid #60a5fa",
            backgroundColor: "#3b82f6",
            color: "#ffffff",
            fontWeight: 600,
            cursor: saving ? "not-allowed" : "pointer"
          }}
        >
          {saving ? "Saving..." : "Save Settings"}
        </button>

        <button
          type="button"
          onClick={handleResetDefaults}
          disabled={saving}
          style={{
            padding: "10px 14px",
            borderRadius: spacing.radiusMd || "8px",
            border: `1px solid ${colors.borderSubtle || "#333"}`,
            backgroundColor: "transparent",
            color: colors.textSecondary,
            cursor: "pointer"
          }}
        >
          Reset Defaults
        </button>

        {statusMessage && (
          <span style={{ fontSize: "13px", color: colors.textSecondary }}>
            {statusMessage}
          </span>
        )}
      </div>
    </div>
  );
}