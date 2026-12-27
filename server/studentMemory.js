// server/studentMemory.js
import admin from "firebase-admin";

function sanitizeFactsObject(rawFacts) {
  if (!rawFacts || typeof rawFacts !== "object" || Array.isArray(rawFacts)) {
    return {};
  }
  const clean = {};
  for (const [k, v] of Object.entries(rawFacts)) {
    if (typeof k === "string" && k.trim() && typeof v === "string" && v.trim()) {
      clean[k.trim()] = v.trim();
    }
  }
  return clean;
}

export async function getStudentMemory(studentId) {
  if (!studentId) {
    return { facts: {} };
  }

  const snap = await admin
    .firestore()
    .collection("studentMemory")
    .doc(studentId)
    .get();

  if (!snap.exists) {
    return { facts: {} };
  }

  const data = snap.data() || {};
  return {
    ...data,
    facts: sanitizeFactsObject(data.facts)
  };
}

export async function updateStudentMemory(studentId, memory) {
  if (!studentId) return;

  const docRef = admin.firestore().collection("studentMemory").doc(studentId);
  const payload = { ...memory };

  if ("facts" in payload) {
    const nextFacts = sanitizeFactsObject(payload.facts);
    const snap = await docRef.get();
    const prevFacts = snap.exists ? sanitizeFactsObject(snap.data()?.facts) : {};

    const mergedFactsUpdate = { ...nextFacts };
    for (const prevKey of Object.keys(prevFacts)) {
      if (!(prevKey in nextFacts)) {
        mergedFactsUpdate[prevKey] = admin.firestore.FieldValue.delete();
      }
    }

    payload.facts = mergedFactsUpdate;
  }

  await docRef.set(payload, { merge: true });
}