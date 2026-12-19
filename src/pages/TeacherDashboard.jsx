// src/pages/TeacherDashboard.jsx
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where
} from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { db, auth } from "../firebase";
import { appStyles as styles, colors } from "../styles/appStyles";

const DEFAULT_CLASS_SETTINGS = {
  tone: "friendly",
  strictness: "medium",
  teachingStyle: "step-by-step",
  simplicity: "high-school",
  blockedTopics: [],
  customRules: []
};

const DEMO_CLASSES = [
  {
    id: "period1_science",
    name: "Science - Period 1",
    subject: "Science",
    grade: "High School",
    period: "Period 1",
    isDemo: true
  },
  {
    id: "period2_math",
    name: "Math - Period 2",
    subject: "Math",
    grade: "High School",
    period: "Period 2",
    isDemo: true
  },
  {
    id: "period3_digital_imaging",
    name: "Digital Imaging - Period 3",
    subject: "Digital Imaging",
    grade: "High School",
    period: "Period 3",
    isDemo: true
  }
];

function slugifyClassId(raw = "") {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/**
 * Safe helper to prevent accidental duplicate class creation.
 * Checks existing doc ID and normalized (name + period) before writing.
 */
export async function createClassSafely({
  id,
  name,
  subject = "General",
  grade = "",
  period = "",
  teacherId = null,
  isDemo = true
}) {
  const cleanId = slugifyClassId(id || `${period || ""}_${name || ""}`);
  if (!cleanId) {
    throw new Error("A valid class ID or name is required.");
  }

  const classesRef = collection(db, "classes");
  const existingDoc = await getDoc(doc(classesRef, cleanId));
  if (existingDoc.exists()) {
    return { id: existingDoc.id, ...existingDoc.data(), alreadyExists: true };
  }

  const normalizedKey = `${(name || "").trim().toLowerCase()}::${(period || "")
    .trim()
    .toLowerCase()}`;

  const allSnap = await getDocs(classesRef);
  const duplicate = allSnap.docs.find((d) => {
    const data = d.data() || {};
    const existingKey = `${(data.name || "").trim().toLowerCase()}::${(
      data.period || ""
    )
      .trim()
      .toLowerCase()}`;
    return normalizedKey !== "::" && existingKey === normalizedKey;
  });

  if (duplicate) {
    return { id: duplicate.id, ...duplicate.data(), alreadyExists: true };
  }

  const newClassPayload = {
    name: (name || cleanId).trim(),
    subject: subject.trim(),
    grade: grade.trim(),
    period: period.trim(),
    teacherId: teacherId || null,
    isDemo: Boolean(isDemo),
    settings: DEFAULT_CLASS_SETTINGS,
    createdAt: new Date().toISOString()
  };

  await setDoc(doc(classesRef, cleanId), newClassPayload);
  return { id: cleanId, ...newClassPayload, alreadyExists: false };
}

export default function TeacherDashboard() {
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setLoading(true);
      try {
        const mergedById = new Map();

        if (user) {
          const ownedQuery = query(
            collection(db, "classes"),
            where("teacherId", "==", user.uid)
          );
          const ownedSnap = await getDocs(ownedQuery);
          ownedSnap.docs.forEach((d) => {
            mergedById.set(d.id, { id: d.id, ...d.data() });
          });
        }

        // In demo mode or if no teacher-owned classes exist yet, load all 3 demo classes
        if (mergedById.size === 0) {
          const demoQuery = query(
            collection(db, "classes"),
            where("isDemo", "==", true)
          );
          const demoSnap = await getDocs(demoQuery);

          demoSnap.docs.forEach((d) => {
            mergedById.set(d.id, { id: d.id, ...d.data() });
          });

          // Ensure Science, Math, and Digital Imaging are all available for testing
          for (const fallback of DEMO_CLASSES) {
            if (!mergedById.has(fallback.id)) {
              mergedById.set(fallback.id, fallback);
            }
          }
        }

        setClasses(Array.from(mergedById.values()));
      } catch (err) {
        console.error("TeacherDashboard class load error:", err);
        setClasses(DEMO_CLASSES);
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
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
                  {cls.name || cls.id}
                </div>
                {cls.subject && (
                  <div style={styles.statLabel}>Subject: {cls.subject}</div>
                )}
                {cls.grade && (
                  <div style={styles.statLabel}>Grade: {cls.grade}</div>
                )}
                {cls.period && (
                  <div style={{ ...styles.statLabel, marginBottom: 0 }}>
                    Period: {cls.period}
                  </div>
                )}
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}