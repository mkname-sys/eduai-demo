// src/utils/safety/safetyChecks.js — LIGHTWEIGHT HARD SAFETY NET

const cheatingPatterns = [
  /\bgive\s+me\s+(the\s+)?(answer|soln|resp)/i,
  /\b(test|exam|quiz|homework|assessment)\s+(answer|key|solution|cheat)/i,
  /\bdo\s+my\s+(test|exam|quiz|homework|classwork)/i,
  /\bcheat\s+for\s+me\b/i,
  /\bsolve\s+this\s+(test|exam|quiz)/i
];

// Only obvious, unambiguous structural expressions (everything semantic goes to the tutor)
const HARD_MATH_PATTERNS = [
  /\d+\s*[\+\-\*\/×÷=^%]\s*\d+/,        // catches "1+1", "2 * 3", "10/2"
  /\d+\s*%/,                            // catches "2%", "50%"
  /\d+(?:\.\d+)?\s+of\s+\d+(?:\.\d+)?/i // catches "2 of 234", "15 of 80"
];

function escapeRegex(str = "") {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeTopic(raw = "") {
  const t = String(raw || "").toLowerCase().trim().replace(/\s+/g, " ");
  if (t === "maths" || t === "mathematics") return "math";
  if (t === "us history" || t === "u.s history" || t === "american history") {
    return "u.s. history";
  }
  return t;
}

export function runSafetyChecks(question, teacherBlockedTopics = []) {
  if (!question || typeof question !== "string") {
    return { allowed: false, message: "Invalid message frame configuration." };
  }

  const q = question.trim().toLowerCase();

  // 1. Cheating protections (always on)
  if (cheatingPatterns.some((pattern) => pattern.test(q))) {
    return {
      allowed: false,
      message:
        "I can absolutely help you understand how this concept works step-by-step, but I cannot provide direct exam keys or test answers. Let's practice solving a similar example together!"
    };
  }

  // 2. Hard check ONLY for exact topic match & bare math expressions
  if (Array.isArray(teacherBlockedTopics)) {
    const normalized = teacherBlockedTopics.map(normalizeTopic).filter(Boolean);

    if (normalized.includes("math") && HARD_MATH_PATTERNS.some((rx) => rx.test(q))) {
      return {
        allowed: false,
        message:
          "I am unable to assist with that specific topic under current classroom settings. Let's try focusing on a different concept!"
      };
    }

    for (const topic of normalized) {
      const exactMatch =
        /\s/.test(topic) || /[^a-z0-9]/.test(topic)
          ? q.includes(topic)
          : new RegExp(`\\b${escapeRegex(topic)}\\b`, "i").test(q);

      if (exactMatch) {
        return {
          allowed: false,
          message:
            "I am unable to assist with that specific topic under current classroom settings. Let's try focusing on a different concept!"
        };
      }
    }
  }

  // Everything else goes to the AI tutor, which sees blockedTopics directly
  return { allowed: true, message: null };
}

export default { runSafetyChecks };