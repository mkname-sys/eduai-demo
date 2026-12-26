// server/aiEngine.js — CORE STUDENT + TEACHER LLM ENGINE
import "dotenv/config";
import OpenAI from "openai";
import admin from "firebase-admin";
import { runSafetyChecks } from "../src/utils/safety/safetyChecks.js";
import { getGlobalMemory, updateGlobalMemory } from "./globalMemory.js";
import { logAIActivity } from "./logAIActivity.js";
import {
  getStudentMemory,
  updateStudentMemory
} from "./studentMemory.js";

const ai = new OpenAI({
  apiKey: process.env.OPENROUTER_API_KEY,
  baseURL: "https://openrouter.ai/api/v1",
  defaultHeaders: {
    "HTTP-Referer": "http://localhost:3001",
    "X-Title": "EDUAI Platform"
  }
});

const studentMemory = {};

let ttcSettings = {
  tone: "friendly",
  blockedTopics: [],
  customRules: []
};

export function updateTTCSettings(newSettings) {
  ttcSettings = { ...ttcSettings, ...newSettings };
}

function parseJsonObject(rawText = "") {
  let cleaned = String(rawText).trim();
  if (cleaned.startsWith("```json")) {
    cleaned = cleaned.replace(/^```json/, "").replace(/```$/, "").trim();
  } else if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```/, "").replace(/```$/, "").trim();
  }
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1) return null;
  return JSON.parse(cleaned.slice(start, end + 1));
}

function inferClassSubject(classId = "") {
  const lower = String(classId).toLowerCase();
  if (lower.includes("science")) return "science";
  if (lower.includes("math")) return "math";
  if (lower.includes("digital_imaging") || lower.includes("imaging") || lower.includes("art"))
    return "digital imaging";
  if (lower.includes("history")) return "history";
  return "";
}

/**
 * Semantic topic blocker: checks whether a student question is meaningfully
 * related to any teacher-blocked topic (e.g., "product of 2 and 2" when "math" is blocked).
 */
export async function checkSemanticTopicBlock(question = "", blockedTopics = []) {
  const cleanTopics = Array.isArray(blockedTopics)
    ? blockedTopics.map((t) => String(t).trim().toLowerCase()).filter(Boolean)
    : [];

  if (!question || cleanTopics.length === 0) {
    return { blocked: false, matchedTopic: null };
  }

  const normalizedQuestion = String(question).toLowerCase();
  const directMatch = cleanTopics.find((topic) =>
    normalizedQuestion.includes(topic)
  );
  if (directMatch) {
    return { blocked: true, matchedTopic: directMatch };
  }

  try {
    const completion = await ai.chat.completions.create({
      model: "meta-llama/llama-3.1-8b-instruct",
      temperature: 0,
      messages: [
        {
          role: "system",
          content: `You are a precise classroom content filter.
Determine ONLY whether the student's question is directly about or a core part of ANY blocked topic listed below:
${cleanTopics.map((t) => `- ${t}`).join("\n")}

Rules:
- If a broad subject like "science" is blocked, core science topics (such as photosynthesis, chemical reactions, Newton's laws, ecosystems, or cell biology) match "science".
- If "math" (or "maths") is blocked, math terms and word problems—including "product" (multiplication), "sum" (addition), "difference" (subtraction), "quotient" (division), percentages/fractions like "2 of 234", equations, and calculations—match "math".
- Do NOT invent unrelated categories or block topics that are not in the blocked list.
- Only return blocked: true when there is a genuine, clear match to one of the listed blocked topics.

Examples:
- Blocked: ["politics"]. Question: "What did Donald Trump say?" -> {"blocked":true,"matchedTopic":"politics"}
- Blocked: ["politics"]. Question: "How does Congress pass a law?" -> {"blocked":true,"matchedTopic":"politics"}
- Blocked: ["science"]. Question: "What is photosynthesis?" -> {"blocked":true,"matchedTopic":"science"}
- Blocked: ["math"]. Question: "what is the product of 2 and 2" -> {"blocked":true,"matchedTopic":"math"}
- Blocked: ["math"]. Question: "what is 2 of 234" -> {"blocked":true,"matchedTopic":"math"}
- Blocked: ["science"]. Question: "How do you solve 2x + 4 = 10?" -> {"blocked":false,"matchedTopic":null}

Output ONLY raw JSON:
{"blocked": true|false, "matchedTopic": "exact topic from list or null"}`
        },
        { role: "user", content: question }
      ]
    });

    const parsed = parseJsonObject(completion.choices?.[0]?.message?.content || "");
    if (!parsed) {
      return { blocked: false, matchedTopic: null };
    }

    const parsedTopic = parsed.matchedTopic
      ? String(parsed.matchedTopic).trim().toLowerCase()
      : null;
    const matched =
      parsedTopic && cleanTopics.includes(parsedTopic)
        ? parsedTopic
        : cleanTopics[0] || null;

    return {
      blocked: Boolean(parsed.blocked),
      matchedTopic: parsed.blocked ? matched : null
    };
  } catch (err) {
    console.error("Semantic topic check error:", err);
    return { blocked: false, matchedTopic: null };
  }
}

function detectTopic(message) {
  const lower = message.toLowerCase().trim();
  if (["hi", "hello", "hey", "yo"].includes(lower)) return "Greeting";
  if (lower.includes("photosynthesis") || lower.includes("plants")) return "photosynthesis";
  if (lower.includes("cell") || lower.includes("mitochondria") || lower.includes("organelle"))
    return "biology";
  if (lower.match(/\d+x\d+/) || lower.includes("multiply") || lower.includes("product"))
    return "multiplication";
  if (lower.includes("equation") || lower.includes("solve")) return "algebra";
  return null;
}

function isContinuation(message, memory) {
  if (!memory || !memory.lastUserMessage) return false;
  const lower = message.toLowerCase();
  const sameTopicWords = ["it", "that", "this", "part", "so", "then", "next"];
  const refersToPrevious =
    sameTopicWords.some((w) => lower.startsWith(w + " ")) ||
    lower.includes("explain that") ||
    lower.includes("again") ||
    lower.includes("what do i do next");

  if (refersToPrevious) return true;

  const newTopic = detectTopic(message);
  const oldTopic = detectTopic(memory.lastUserMessage);
  if (newTopic && oldTopic && newTopic === oldTopic) return true;

  return false;
}

function detectStudentState(message) {
  const lower = message.toLowerCase();
  if (
    lower.includes("idk") ||
    lower.includes("i don't know") ||
    lower.includes("you tell me") ||
    lower.includes("explain")
  )
    return "confused";
  if (
    lower.includes("bro") ||
    lower.includes("wtf") ||
    lower.includes("annoying") ||
    lower.includes("just tell me")
  )
    return "frustrated";
  if (lower.includes("i think") || lower.includes("maybe") || lower.includes("is it because"))
    return "confident";
  return "normal";
}

async function classifyStudentMessage(message, topic = "") {
  const clean = String(message || "").trim();
  if (!clean) {
    return { isQuestion: false, isStruggling: false };
  }

  const fallbackIsQuestion =
    clean.endsWith("?") ||
    /^(who|what|when|where|why|how|can|could|would|should|is|are|do|does|did|explain|quiz|help|define|compare|solve)\b/i.test(
      clean
    );

  const fallbackIsStruggling =
    /\b(confused|confusing|lost|stuck|idk|don't understand|do not understand|explain again|makes no sense|frustrated)\b/i.test(
      clean
    );

  try {
    const completion = await ai.chat.completions.create({
      model: "meta-llama/llama-3.1-8b-instruct",
      temperature: 0,
      messages: [
        {
          role: "system",
          content:
            'You classify student chat messages for a classroom analytics dashboard. Reply ONLY with valid JSON: {"isQuestion": boolean, "isStruggling": boolean}. ' +
            "Set isQuestion=true only if the student is asking a question, seeking an explanation/help/practice, or requesting learning guidance (NOT casual greetings like 'hi'/'hey', acknowledgements like 'ok'/'thanks', or random filler). " +
            "Set isStruggling=true only if the student expresses confusion, being stuck, or frustration."
        },
        {
          role: "user",
          content: `Topic context: ${topic || "none"}\nMessage: ${clean}`
        }
      ]
    });

    const parsed = parseJsonObject(completion.choices?.[0]?.message?.content || "");
    if (parsed) {
      return {
        isQuestion:
          typeof parsed.isQuestion === "boolean"
            ? parsed.isQuestion
            : fallbackIsQuestion,
        isStruggling:
          typeof parsed.isStruggling === "boolean"
            ? parsed.isStruggling
            : fallbackIsStruggling
      };
    }
  } catch (err) {
    console.error("Message classification fallback:", err);
  }

  return {
    isQuestion: fallbackIsQuestion,
    isStruggling: fallbackIsStruggling
  };
}

// ============================================================================
// DYNAMIC STUDENT MEMORY HELPERS (AI = Interpreter, Code = Authority)
// ============================================================================

const SENSITIVE_PATTERNS = [
  /\b\d{3}[-.\s]?\d{2}[-.\s]?\d{4}\b/, // SSN-like
  /\b\d{3}[-.\s]?\d{3}[-.\s]?\d{4}\b/, // Phone-like
  /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i, // Email
  /\b(password|passcode|ssn|social security|home address|street address|credit card|diagnosis|medication|prescription|therapy)\b/i
];

function normalizeMemoryKey(rawKey = "") {
  return String(rawKey)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
}

function isSafeMemoryEntry(key, value) {
  if (!key || !value) return false;
  if (key.length > 48 || value.length > 140) return false;
  const combined = `${key.replace(/_/g, " ")} ${value}`;
  return !SENSITIVE_PATTERNS.some((rx) => rx.test(combined));
}

function findMatchingFactKeys(targetKey = "", existingFacts = {}) {
  const normTarget = normalizeMemoryKey(targetKey);
  if (!normTarget) return [];

  const keys = Object.keys(existingFacts);
  const direct = keys.filter((k) => normalizeMemoryKey(k) === normTarget);
  if (direct.length > 0) return direct;

  return keys.filter((k) => {
    const normExisting = normalizeMemoryKey(k);
    return (
      normTarget.endsWith(`_${normExisting}`) ||
      normExisting.endsWith(`_${normTarget}`) ||
      normTarget.includes(normExisting)
    );
  });
}

function shouldRunMemoryExtraction(message = "", existingFacts = {}) {
  const lower = String(message).toLowerCase();
  const hasPersonalSignal =
    /\b(my|i|i'm|im|i've|remember|forget|actually|correction|instead|not anymore|don't like|dont like|fav|favorite|prefer|like|love|hate|did i say|told you|know about me|what is|whats|what's)\b/.test(
      lower
    );

  if (hasPersonalSignal) return true;

  const existingKeys = Object.keys(existingFacts);
  return existingKeys.some((k) => {
    const words = k.split("_").filter((w) => w.length > 2);
    return words.some((w) => lower.includes(w));
  });
}

async function extractMemoryIntents(message, existingFacts = {}) {
  const existingKeys = Object.keys(existingFacts);

  try {
    const completion = await ai.chat.completions.create({
      model: "meta-llama/llama-3.1-8b-instruct",
      temperature: 0,
      messages: [
        {
          role: "system",
          content: `You extract student memory intents for an educational assistant.
Return ONLY valid JSON matching this structure:
{
  "saveOrUpdate": [
    { "key": "snake_case_topic", "value": "concise stated fact", "explicit": true }
  ],
  "forgetKeys": ["snake_case_topic"],
  "isRecall": false
}

Strict rules:
- Extract ONLY facts explicitly stated by the student or that they ask you to remember/update/correct.
- Handle multiple facts in one message (e.g., "My favorite car brand is Ferrari and my favorite food is pizza").
- Handle typos, slang, and casual phrasing (e.g., "whats my fav plnet" -> isRecall: true).
- Do NOT infer unstated preferences or categories (e.g., if a student says "I love basketball", do NOT invent "favorite_sport": "basketball" unless they call it their favorite or ask to remember it as a favorite).
- Reuse existing keys when updating/correcting/forgetting an existing memory: ${JSON.stringify(existingKeys)}.
- Never extract sensitive personal, health, contact, or account information.
- Set "isRecall": true if the student is asking what they previously shared, liked, said, or asked you to remember.`
        },
        { role: "user", content: message }
      ]
    });

    const parsed = parseJsonObject(completion.choices?.[0]?.message?.content || "");
    if (!parsed || typeof parsed !== "object") {
      return { saveOrUpdate: [], forgetKeys: [], isRecall: false };
    }

    const saveOrUpdate = Array.isArray(parsed.saveOrUpdate)
      ? parsed.saveOrUpdate
          .filter((item) => item && item.explicit !== false)
          .map((item) => ({
            key: normalizeMemoryKey(item.key),
            value: String(item.value || "").trim().slice(0, 140)
          }))
          .filter((item) => isSafeMemoryEntry(item.key, item.value))
      : [];

    const forgetKeys = Array.isArray(parsed.forgetKeys)
      ? parsed.forgetKeys.map((k) => normalizeMemoryKey(k)).filter(Boolean)
      : [];

    return {
      saveOrUpdate,
      forgetKeys,
      isRecall: Boolean(parsed.isRecall)
    };
  } catch (err) {
    console.error("Memory extraction error:", err);
    return { saveOrUpdate: [], forgetKeys: [], isRecall: false };
  }
}

function buildPrompt(
  message,
  topic,
  continuation,
  memory,
  runtimeSettings,
  classSubject = "",
  memoryFactsSection = ""
) {
  const studentState = detectStudentState(message);

  let style = `
You are EDUAI, an adaptive educational assistant.

IMPORTANT:
The classroom settings below are mandatory.
You must follow them even if they conflict with your default behavior.

Current Classroom Settings:

- Tone: ${runtimeSettings.tone}
- Strictness: ${runtimeSettings.strictness}
- Teaching Style: ${runtimeSettings.teachingStyle}
- Reading Level: ${runtimeSettings.simplicity}
${classSubject ? `- Class Subject: ${classSubject}\n` : ""}`;

  style += `
GROUNDING & CONTINUATION RULES (MANDATORY):
- NEVER invent prior lessons, past assignments, or previous conversations that are not shown in the conversation messages or saved student preferences.
- NEVER quote or mention internal system/prompt labels such as "Known Student Facts" or "Current Classroom Settings" to the student.
- If the student replies with a short confirmation like "sure", "yes", or "okay" and there is a prior assistant message shown, directly follow through on what you just offered or asked in that previous message.
- If the student asks about a personal preference or fact that is not saved in the student preferences below, say clearly that you don't have that saved yet—do NOT guess or make one up.
`;

  if (classSubject) {
    style += `
CLASS SUBJECT FOCUS:
- You are assisting in a ${classSubject} class. Keep examples, study connections, and follow-up suggestions anchored to ${classSubject} rather than bringing up unrelated subjects.
`;
  }

  if (runtimeSettings.blockedTopics && runtimeSettings.blockedTopics.length > 0) {
    style += `
BLOCKED TOPICS (MANDATORY — NEVER DISCUSS, SOLVE, OR ANSWER):
${runtimeSettings.blockedTopics.map((t) => `- ${t}`).join("\n")}

Before answering, check if the student's question falls under ANY blocked topic above—including synonyms, subtopics, math operations (such as "product" meaning multiplication or percentages/ratios), related people, or events. If it does, do NOT answer or solve it; politely refuse in 1-2 short sentences and redirect to allowed schoolwork.
`;
  }

  if (runtimeSettings.tone === "friendly") {
    style += `
FRIENDLY MODE (MANDATORY):
- Be warm and encouraging.
- Be supportive.
- Make students feel comfortable asking questions.
`;
  }

  if (runtimeSettings.tone === "neutral") {
    style += `
NEUTRAL MODE (MANDATORY):
- Be objective.
- Be factual.
- Avoid excessive encouragement.
`;
  }

  if (runtimeSettings.tone === "strict") {
    style += `
STRICT TONE MODE (MANDATORY):
- Be academic and professional.
- Focus on learning outcomes.
- Avoid excessive praise.
`;
  }

  if (runtimeSettings.strictness === "high") {
    style += `
HIGH STRICTNESS MODE (MANDATORY):
- Challenge students to think.
- Encourage reasoning before answers.
- Ask students what they think when appropriate.
- Avoid immediately giving away solutions.
`;
  }

  if (runtimeSettings.strictness === "medium") {
    style += `
MEDIUM STRICTNESS MODE:
- Use a balanced teaching approach.
`;
  }

  if (runtimeSettings.strictness === "low") {
    style += `
LOW STRICTNESS MODE (MANDATORY):
- Give direct help.
- Offer hints freely.
- Focus on support rather than challenge.
`;
  }

  if (runtimeSettings.teachingStyle === "socratic") {
    style += `
SOCRATIC MODE (MANDATORY):
- Begin with a thoughtful question whenever possible.
- Guide students toward the answer.
- Encourage critical thinking.
- Ask before explaining.
DO NOT immediately give a full answer unless necessary.
`;
  }

  if (runtimeSettings.teachingStyle === "lecture") {
    style += `
LECTURE MODE (MANDATORY):
- Explain directly.
- Teach clearly.
- Deliver complete explanations.
- Minimize questioning.
`;
  }

  if (runtimeSettings.teachingStyle === "step-by-step") {
    style += `
STEP-BY-STEP MODE (MANDATORY):
- Break concepts into small steps.
- Explain ideas sequentially.
- Build understanding gradually.
`;
  }

  if (runtimeSettings.simplicity === "elementary") {
    style += `
ELEMENTARY LEVEL MODE (MANDATORY):
You MUST:
- Use simple vocabulary.
- Use everyday examples.
- Explain concepts for young learners.
You MUST NOT:
- Use advanced terminology unless explained.
- Assume prior academic knowledge.
`;
  }

  if (runtimeSettings.simplicity === "middle-school") {
    style += `
MIDDLE SCHOOL MODE:
- Use moderate educational language.
- Explain unfamiliar concepts.
- Balance simplicity with accuracy.
`;
  }

  if (runtimeSettings.simplicity === "high-school") {
    style += `
HIGH SCHOOL LEVEL MODE (MANDATORY):
You MUST:
- Use academic vocabulary.
- Use scientific terminology.
- Provide deeper explanations.
- Explain concepts at a secondary-school level.
You MUST NOT:
- Use childish language.
- Use phrases like "magic power" or "superpower".
- Explain concepts as if teaching elementary students.
`;
  }

  if (studentState === "confused") {
    style += `\nThe student is confused. Provide extra clarity.\n`;
  }

  if (studentState === "frustrated") {
    style += `\nThe student is frustrated. Remain encouraging and patient.\n`;
  }

  if (topic) {
    style += `\nThe student is asking about:\n${topic}\n`;
  }

  if (runtimeSettings.customRules && runtimeSettings.customRules.length > 0) {
    style += `
Strict Classroom Guidelines:
${runtimeSettings.customRules.map((rule) => `- ${rule}`).join("\n")}
`;
  }

  return `
${style}
${memoryFactsSection}
Student Current Message:
"${message}"

The classroom settings above are mandatory.
Generate the response now.
`;
}

// 🟦 STUDENT CORE BRAIN PROCESS
export async function handleStudentMessage(
  message,
  studentId,
  classSettings = {},
  classId = "global-hub",
  lastContext = {}
) {
  const globalMemory = await getGlobalMemory();
  const persistentMemory = await getStudentMemory(studentId);

  if (!globalMemory.firstTimeStudentGreeting) {
    await updateGlobalMemory({ firstTimeStudentGreeting: true });

    return {
      response: `
Hi there! I'm EDUAI, your personal learning assistant.

I help you understand topics, explain concepts, guide you step-by-step, and answer questions in a simple, friendly way.

Ask me anything — let's learn together!
      `,
      mode: "intro",
      topic: null
    };
  }

  const db = admin.firestore();
  let classSubject = inferClassSubject(classId);

  if (classId && classId !== "global-hub") {
    try {
      const classDoc = await db.collection("classes").doc(classId).get();
      if (classDoc.exists && classDoc.data()?.subject) {
        classSubject = String(classDoc.data().subject).toLowerCase();
      }
    } catch (err) {
      console.error("Class subject lookup error:", err);
    }
  }

  const classBlockedTopics = Array.isArray(classSettings?.blockedTopics)
    ? classSettings.blockedTopics
    : [];
  const classCustomRules = Array.isArray(classSettings?.customRules)
    ? classSettings.customRules
    : [];

  const runtimeSettings = {
    tone: classSettings?.tone || ttcSettings.tone || "friendly",
    strictness: classSettings?.strictness || "medium",
    teachingStyle: classSettings?.teachingStyle || "step-by-step",
    simplicity: classSettings?.simplicity || "high-school",
    blockedTopics: [...new Set(classBlockedTopics)],
    customRules: [...new Set(classCustomRules)]
  };

  // Shared student memory across all classes for this studentId
  const memoryKey = String(studentId || "session-id");
  const dbFacts =
    persistentMemory?.facts && typeof persistentMemory.facts === "object"
      ? persistentMemory.facts
      : {};

  if (!studentMemory[memoryKey]) {
    studentMemory[memoryKey] = {
      topic: lastContext.topic || null,
      lastUserMessage: lastContext.lastUserMessage || null,
      lastAiMessage: lastContext.lastAiMessage || null,
      facts: { ...dbFacts }
    };
  } else {
    studentMemory[memoryKey].facts = { ...dbFacts };
    if (!studentMemory[memoryKey].lastUserMessage && lastContext.lastUserMessage) {
      studentMemory[memoryKey].lastUserMessage = lastContext.lastUserMessage;
    }
    if (!studentMemory[memoryKey].lastAiMessage && lastContext.lastAiMessage) {
      studentMemory[memoryKey].lastAiMessage = lastContext.lastAiMessage;
    }
    if (!studentMemory[memoryKey].topic && lastContext.topic) {
      studentMemory[memoryKey].topic = lastContext.topic;
    }
  }
  const memory = studentMemory[memoryKey];

  let savedEntries = [];
  let forgottenKeys = [];
  let isRecallTurn = false;

  if (shouldRunMemoryExtraction(message, memory.facts)) {
    const memoryIntent = await extractMemoryIntents(message, memory.facts);
    isRecallTurn = Boolean(memoryIntent.isRecall);
    let memoryChanged = false;

    for (const rawForgetKey of memoryIntent.forgetKeys) {
      const matchedKeys = findMatchingFactKeys(rawForgetKey, memory.facts);
      for (const mk of matchedKeys) {
        delete memory.facts[mk];
        forgottenKeys.push(mk);
        memoryChanged = true;
      }
    }

    for (const entry of memoryIntent.saveOrUpdate) {
      const existingMatches = findMatchingFactKeys(entry.key, memory.facts);
      const targetKey = existingMatches[0] || entry.key;

      if (memory.facts[targetKey] !== entry.value) {
        memory.facts[targetKey] = entry.value;
        savedEntries.push({ key: targetKey, value: entry.value });
        memoryChanged = true;
      }
    }

    if (memoryChanged) {
      await updateStudentMemory(studentId, {
        facts: memory.facts,
        updatedAt: Date.now()
      });
    }
  }

  // 1. Fast keyword & cheating check
  const safetyStatus = runSafetyChecks(message, runtimeSettings.blockedTopics);
  if (!safetyStatus.allowed) {
    await logAIActivity({
      userId: studentId,
      classId,
      role: "student",
      subject: memory.topic || "unknown",
      safetyTriggered: true
    });
    if (classId !== "global-hub") {
      try {
        await db.collection("classes").doc(classId).collection("activityLogs").add({
          message,
          topic: memory.topic || "Blocked Topic",
          mode: "blocked",
          status: "blocked",
          isQuestion: false,
          studentState: detectStudentState(message),
          timestamp: new Date().toISOString()
        });
      } catch (err) {
        console.error("Blocked log error:", err);
      }
    }

    return {
      response: safetyStatus.message,
      mode: "blocked",
      topic: memory.topic
    };
  }

  // 2. Semantic topic blocking check
  const semanticBlock = await checkSemanticTopicBlock(message, runtimeSettings.blockedTopics);
  if (semanticBlock.blocked) {
    await logAIActivity({
      userId: studentId,
      classId,
      role: "student",
      subject: semanticBlock.matchedTopic || "Blocked Topic",
      safetyTriggered: true
    });
    if (classId !== "global-hub") {
      try {
        await db.collection("classes").doc(classId).collection("activityLogs").add({
          message,
          topic: semanticBlock.matchedTopic || "Blocked Topic",
          mode: "blocked",
          status: "blocked",
          isQuestion: false,
          studentState: detectStudentState(message),
          timestamp: new Date().toISOString()
        });
      } catch (err) {
        console.error("Semantic blocked log error:", err);
      }
    }

    return {
      response:
        "I am unable to assist with that specific topic under current classroom settings. Let's try focusing on a different concept!",
      mode: "blocked",
      topic: semanticBlock.matchedTopic || memory.topic
    };
  }

  const detected = detectTopic(message);
  const continuation = isContinuation(message, memory);
  const topic = detected || (continuation ? memory.topic : null);

  const memoryLines = Object.entries(memory.facts || {})
    .map(([key, value]) => `- ${key.replace(/_/g, " ")}: ${value}`)
    .join("\n");

  const memoryUpdatesNote = [
    savedEntries.length > 0
      ? `Just saved/updated: ${savedEntries.map((e) => `${e.key.replace(/_/g, " ")} = ${e.value}`).join(", ")}. Confirm briefly and naturally.`
      : "",
    forgottenKeys.length > 0
      ? `Just forgotten/cleared: ${forgottenKeys.map((k) => k.replace(/_/g, " ")).join(", ")}. Confirm briefly and say it is no longer saved.`
      : "",
    isRecallTurn
      ? "The student is asking to recall something they shared. State the exact matching saved value directly and clearly."
      : ""
  ]
    .filter(Boolean)
    .join("\n");

  const memoryFactsSection =
    memoryLines || memoryUpdatesNote
      ? `\nSaved Student Preferences (ONLY use items listed here; do NOT claim cleared items are still saved):\n${memoryLines || "- (none saved yet)"}${memoryUpdatesNote ? `\n${memoryUpdatesNote}` : ""}\n`
      : "";

  const prompt = buildPrompt(
    message,
    topic,
    continuation,
    memory,
    runtimeSettings,
    classSubject,
    memoryFactsSection
  );

  const chatMessages = [{ role: "system", content: prompt }];
  if (memory.lastUserMessage && memory.lastAiMessage) {
    chatMessages.push({ role: "user", content: memory.lastUserMessage });
    chatMessages.push({ role: "assistant", content: memory.lastAiMessage });
  }
  chatMessages.push({ role: "user", content: message });

  let aiResponse = "";

  try {
    const completion = await ai.chat.completions.create({
      model: "meta-llama/llama-3.1-8b-instruct",
      messages: chatMessages
    });

    if (completion?.choices?.[0]?.message?.content) {
      aiResponse = completion.choices[0].message.content;
    }
  } catch (err) {
    console.error("AI completion error:", err);
    aiResponse = "";
  }

  if (!aiResponse) {
    aiResponse =
      "I couldn't reach the AI tutor properly just now. Try asking again in a moment.";
  }

  const classification = await classifyStudentMessage(message, topic);
  const computedStudentState = classification.isStruggling
    ? "confused"
    : detectStudentState(message);

  memory.topic = topic;
  memory.lastUserMessage = message;
  memory.lastAiMessage = aiResponse;

  if (classId !== "global-hub") {
    try {
      await db.collection("classes").doc(classId).collection("activityLogs").add({
        message,
        topic: topic || "General Study Guidance",
        mode: continuation ? "continuation" : "tutor",
        isQuestion: classification.isQuestion,
        studentState: computedStudentState,
        timestamp: new Date().toISOString()
      });
    } catch (err) {
      console.error("Firestore logging error:", err);
    }
  }

  await logAIActivity({
    userId: studentId,
    classId,
    role: "student",
    subject: topic || "unknown",
    safetyTriggered: false
  });

  return {
    response: aiResponse,
    mode: continuation ? "continuation" : "tutor",
    topic
  };
}

function detectDocumentIntent(currentDocument = "") {
  return currentDocument && currentDocument.trim() ? "update" : "new";
}

// 🟩 TEACHER CONTENT ENGINE (AI Content Chat)
export async function generateTeacherDocument({
  message,
  currentDocument = "",
  history = []
}) {
  const globalMemory = await getGlobalMemory();

  if (!globalMemory.firstTimeTeacherContentChat) {
    await updateGlobalMemory({ firstTimeTeacherContentChat: true });

    return {
      html: `
<h2>Welcome to the EDUAI Content Chat!</h2>
<p>This tool helps you generate lessons, worksheets, quizzes, study guides, and full curriculum materials.</p>
<p>Describe any topic, lesson plan, or assignment, and I'll create clean, structured HTML you can export as a PDF.</p>
<p>Type your first request to begin building content.</p>
      `.trim(),
      mode: "document",
      docAction: "new"
    };
  }

  const docAction = detectDocumentIntent(currentDocument);

  const systemPrompt =
    docAction === "update" && currentDocument
      ? `You are an EDUAI curriculum assistant.
ALWAYS output clean HTML only.
Use <h2>, <h3>, <p>, <ul>, <li>, <strong>.
Do NOT use markdown code fences.
You are updating or extending an existing classroom document. Preserve existing sections unless asked to simplify or revise them, and integrate the teacher's requested change cleanly into the full HTML document.`
      : `You are an EDUAI curriculum assistant.
ALWAYS output clean HTML only.
Use <h2>, <h3>, <p>, <ul>, <li>, <strong>.
Do NOT use markdown code fences.
Create a complete, well-structured HTML classroom document for the teacher's requested topic.`;

  const messages = [
    { role: "system", content: systemPrompt },
    ...history.slice(-6).map((m) => ({
      role: m.role === "teacher" ? "user" : "assistant",
      content: m.text
    }))
  ];

  if (docAction === "update" && currentDocument) {
    messages.push({
      role: "system",
      content: `[EXISTING DOCUMENT]:\n${currentDocument}\n\nUpdate or append to this document according to the teacher's request and return the complete HTML.`
    });
  }

  messages.push({ role: "user", content: message });

  let htmlReply = "";

  try {
    const completion = await ai.chat.completions.create({
      model: "meta-llama/llama-3.1-8b-instruct",
      messages,
      temperature: 0.4
    });

    if (completion?.choices?.[0]?.message?.content) {
      htmlReply = completion.choices[0].message.content.trim();
    }
  } catch (err) {
    console.error("Teacher document AI error:", err);
    htmlReply = "<p>Sorry, the document engine encountered an issue.</p>";
  }

  if (htmlReply.startsWith("```html")) {
    htmlReply = htmlReply.replace(/^```html/, "").replace(/```$/, "").trim();
  } else if (htmlReply.startsWith("```")) {
    htmlReply = htmlReply.replace(/^```/, "").replace(/```$/, "").trim();
  }

  return { html: htmlReply, mode: "document", docAction };
}