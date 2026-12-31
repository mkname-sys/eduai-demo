// server/aiEngine.js — CORE STUDENT + TEACHER LLM ENGINE
import "dotenv/config";
import OpenAI from "openai";
import admin from "firebase-admin";
import { runSafetyChecks } from "../src/utils/safety/safetyChecks.js";
import { getGlobalMemory, updateGlobalMemory } from "./globalMemory.js";
import { logAIActivity } from "./logAIActivity.js";
import { getStudentMemory, updateStudentMemory } from "./studentMemory.js";
import { searchWebImages } from "./imageSearch.js";
import { searchReferenceDocuments } from "./docSearch.js";

const MODEL = "meta-llama/llama-3.1-8b-instruct";

const ai = new OpenAI({
  apiKey: process.env.OPENROUTER_API_KEY,
  baseURL: "https://openrouter.ai/api/v1",
  defaultHeaders: {
    "HTTP-Referer": "http://localhost:3001",
    "X-Title": "EDUAI Platform"
  }
});

const studentMemory = {};

function parseJsonObject(rawText = "") {
  const cleaned = String(rawText)
    .trim()
    .replace(/^```json/, "")
    .replace(/^```/, "")
    .replace(/```$/, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1) return null;
  return JSON.parse(cleaned.slice(start, end + 1));
}

function escapeHtml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function inferClassSubject(classId = "") {
  const lower = String(classId).toLowerCase();
  if (lower.includes("science")) return "science";
  if (lower.includes("math")) return "math";
  if (
    lower.includes("digital_imaging") ||
    lower.includes("imaging") ||
    lower.includes("art")
  ) {
    return "digital imaging";
  }
  if (lower.includes("history")) return "history";
  return "";
}

export async function checkSemanticTopicBlock(question = "", blockedTopics = []) {
  const cleanTopics = Array.isArray(blockedTopics)
    ? blockedTopics.map((t) => String(t).trim().toLowerCase()).filter(Boolean)
    : [];

  if (!question || cleanTopics.length === 0) {
    return { blocked: false, matchedTopic: null };
  }

  const normalizedQuestion = String(question).toLowerCase();
  const directMatch = cleanTopics.find((topic) => normalizedQuestion.includes(topic));
  if (directMatch) {
    return { blocked: true, matchedTopic: directMatch };
  }

  try {
    const completion = await ai.chat.completions.create({
      model: MODEL,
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

Output ONLY raw JSON:
{"blocked": true|false, "matchedTopic": "exact topic from list or null"}`
        },
        { role: "user", content: question }
      ]
    });

    const parsed = parseJsonObject(completion.choices?.[0]?.message?.content || "");
    if (!parsed) return { blocked: false, matchedTopic: null };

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
  if (lower.includes("cell") || lower.includes("mitochondria") || lower.includes("organelle")) {
    return "biology";
  }
  if (lower.match(/\d+x\d+/) || lower.includes("multiply") || lower.includes("product")) {
    return "multiplication";
  }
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
  return Boolean(newTopic && oldTopic && newTopic === oldTopic);
}

function detectStudentState(message) {
  const lower = message.toLowerCase();
  if (
    lower.includes("idk") ||
    lower.includes("i don't know") ||
    lower.includes("you tell me") ||
    lower.includes("explain")
  ) {
    return "confused";
  }
  if (
    lower.includes("bro") ||
    lower.includes("wtf") ||
    lower.includes("annoying") ||
    lower.includes("just tell me")
  ) {
    return "frustrated";
  }
  if (lower.includes("i think") || lower.includes("maybe") || lower.includes("is it because")) {
    return "confident";
  }
  return "normal";
}

async function classifyStudentMessage(message, topic = "") {
  const clean = String(message || "").trim();
  if (!clean) return { isQuestion: false, isStruggling: false };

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
      model: MODEL,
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

  return { isQuestion: fallbackIsQuestion, isStruggling: fallbackIsStruggling };
}

const SENSITIVE_PATTERNS = [
  /\b\d{3}[-.\s]?\d{2}[-.\s]?\d{4}\b/,
  /\b\d{3}[-.\s]?\d{3}[-.\s]?\d{4}\b/,
  /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i,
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
  if (!key || !value || key.length > 48 || value.length > 140) return false;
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

  return Object.keys(existingFacts).some((k) =>
    k
      .split("_")
      .filter((w) => w.length > 2)
      .some((w) => lower.includes(w))
  );
}

async function extractMemoryIntents(message, existingFacts = {}) {
  const existingKeys = Object.keys(existingFacts);

  try {
    const completion = await ai.chat.completions.create({
      model: MODEL,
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
- Do NOT infer unstated preferences or categories.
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

const MODE_BLOCKS = {
  tone: {
    friendly:
      "\nFRIENDLY MODE (MANDATORY):\n- Be warm, encouraging, and supportive.\n- Make students feel comfortable asking questions.\n",
    neutral:
      "\nNEUTRAL MODE (MANDATORY):\n- Be objective and factual.\n- Avoid excessive encouragement.\n",
    strict:
      "\nSTRICT TONE MODE (MANDATORY):\n- Be academic and professional.\n- Focus on learning outcomes and avoid excessive praise.\n"
  },
  strictness: {
    high:
      "\nHIGH STRICTNESS MODE (MANDATORY):\n- Challenge students to think and encourage reasoning before answers.\n- Avoid immediately giving away solutions.\n",
    medium: "\nMEDIUM STRICTNESS MODE:\n- Use a balanced teaching approach.\n",
    low:
      "\nLOW STRICTNESS MODE (MANDATORY):\n- Give direct help and offer hints freely.\n- Focus on support rather than challenge.\n"
  },
  teachingStyle: {
    socratic:
      "\nSOCRATIC MODE (MANDATORY):\n- Begin with a thoughtful question whenever possible to guide students.\n- Ask before explaining unless necessary.\n",
    lecture:
      "\nLECTURE MODE (MANDATORY):\n- Explain directly and clearly with complete explanations.\n- Minimize questioning.\n",
    "step-by-step":
      "\nSTEP-BY-STEP MODE (MANDATORY):\n- Break concepts into small steps and build understanding gradually.\n"
  },
  simplicity: {
    elementary:
      "\nELEMENTARY LEVEL MODE (MANDATORY):\n- Use simple vocabulary and everyday examples.\n- Do NOT use advanced terminology unless explained or assume prior academic knowledge.\n",
    "middle-school":
      "\nMIDDLE SCHOOL MODE:\n- Use moderate educational language and explain unfamiliar concepts.\n",
    "high-school":
      "\nHIGH SCHOOL LEVEL MODE (MANDATORY):\n- Use academic and scientific terminology with secondary-school depth.\n- Do NOT use childish language or phrases like 'magic power' or 'superpower'.\n"
  }
};

function buildPrompt(
  message,
  topic,
  runtimeSettings,
  classSubject = "",
  memoryFactsSection = ""
) {
  const studentState = detectStudentState(message);

  let prompt = `
You are EDUAI, an adaptive educational assistant.
The classroom settings below are mandatory and override default behavior.

Current Classroom Settings:
- Tone: ${runtimeSettings.tone}
- Strictness: ${runtimeSettings.strictness}
- Teaching Style: ${runtimeSettings.teachingStyle}
- Reading Level: ${runtimeSettings.simplicity}
${classSubject ? `- Class Subject: ${classSubject}\n` : ""}
GROUNDING & CONTINUATION RULES (MANDATORY):
- NEVER invent prior lessons, past assignments, or previous conversations not shown in the conversation messages or saved student preferences.
- NEVER quote or mention internal system/prompt labels such as "Known Student Facts" or "Current Classroom Settings" to the student.
- If the student replies with a short confirmation like "sure", "yes", or "okay" and there is a prior assistant message shown, directly follow through on what you just offered or asked in that previous message.
- If the student asks about a personal preference or fact not saved in the student preferences below, say clearly that you don't have that saved yet—do NOT guess or make one up.
`;

  if (classSubject) {
    prompt += `\nCLASS SUBJECT FOCUS:\n- Keep examples, study connections, and follow-up suggestions anchored to ${classSubject} rather than bringing up unrelated subjects.\n`;
  }

  if (runtimeSettings.blockedTopics?.length > 0) {
    prompt += `
BLOCKED TOPICS (MANDATORY — NEVER DISCUSS, SOLVE, OR ANSWER):
${runtimeSettings.blockedTopics.map((t) => `- ${t}`).join("\n")}

If the student's question falls under ANY blocked topic above—including synonyms, subtopics, math operations, related people, or events—do NOT answer or solve it; politely refuse in 1-2 short sentences and redirect to allowed schoolwork.
`;
  }

  prompt += MODE_BLOCKS.tone[runtimeSettings.tone] || "";
  prompt += MODE_BLOCKS.strictness[runtimeSettings.strictness] || "";
  prompt += MODE_BLOCKS.teachingStyle[runtimeSettings.teachingStyle] || "";
  prompt += MODE_BLOCKS.simplicity[runtimeSettings.simplicity] || "";

  if (studentState === "confused") {
    prompt += "\nThe student is confused. Provide extra clarity.\n";
  } else if (studentState === "frustrated") {
    prompt += "\nThe student is frustrated. Remain encouraging and patient.\n";
  }

  if (topic) {
    prompt += `\nThe student is asking about:\n${topic}\n`;
  }

  if (runtimeSettings.customRules?.length > 0) {
    prompt += `
Strict Classroom Guidelines:
${runtimeSettings.customRules.map((rule) => `- ${rule}`).join("\n")}
`;
  }

  return `${prompt}${memoryFactsSection}\nStudent Current Message:\n"${message}"\n\nGenerate the response now.`;
}

async function logActivity(db, classId, payload) {
  if (classId === "global-hub") return;
  try {
    await db.collection("classes").doc(classId).collection("activityLogs").add({
      ...payload,
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    console.error("Activity log error:", err);
  }
}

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

  const runtimeSettings = {
    tone: classSettings?.tone || "friendly",
    strictness: classSettings?.strictness || "medium",
    teachingStyle: classSettings?.teachingStyle || "step-by-step",
    simplicity: classSettings?.simplicity || "high-school",
    blockedTopics: [...new Set(classSettings?.blockedTopics || [])],
    customRules: [...new Set(classSettings?.customRules || [])]
  };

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
      for (const mk of findMatchingFactKeys(rawForgetKey, memory.facts)) {
        delete memory.facts[mk];
        forgottenKeys.push(mk);
        memoryChanged = true;
      }
    }

    for (const entry of memoryIntent.saveOrUpdate) {
      const targetKey = findMatchingFactKeys(entry.key, memory.facts)[0] || entry.key;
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

  const safetyStatus = runSafetyChecks(message, runtimeSettings.blockedTopics);
  if (!safetyStatus.allowed) {
    await logAIActivity({
      userId: studentId,
      classId,
      role: "student",
      subject: memory.topic || "unknown",
      safetyTriggered: true
    });
    await logActivity(db, classId, {
      message,
      topic: memory.topic || "Blocked Topic",
      mode: "blocked",
      status: "blocked",
      isQuestion: false,
      studentState: detectStudentState(message)
    });
    return { response: safetyStatus.message, mode: "blocked", topic: memory.topic };
  }

  const semanticBlock = await checkSemanticTopicBlock(
    message,
    runtimeSettings.blockedTopics
  );
  if (semanticBlock.blocked) {
    await logAIActivity({
      userId: studentId,
      classId,
      role: "student",
      subject: semanticBlock.matchedTopic || "Blocked Topic",
      safetyTriggered: true
    });
    await logActivity(db, classId, {
      message,
      topic: semanticBlock.matchedTopic || "Blocked Topic",
      mode: "blocked",
      status: "blocked",
      isQuestion: false,
      studentState: detectStudentState(message)
    });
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
      ? `Just saved/updated: ${savedEntries
          .map((e) => `${e.key.replace(/_/g, " ")} = ${e.value}`)
          .join(", ")}. Confirm briefly and naturally.`
      : "",
    forgottenKeys.length > 0
      ? `Just forgotten/cleared: ${forgottenKeys
          .map((k) => k.replace(/_/g, " "))
          .join(", ")}. Confirm briefly and say it is no longer saved.`
      : "",
    isRecallTurn
      ? "The student is asking to recall something they shared. State the exact matching saved value directly and clearly."
      : ""
  ]
    .filter(Boolean)
    .join("\n");

  const memoryFactsSection =
    memoryLines || memoryUpdatesNote
      ? `\nSaved Student Preferences (ONLY use items listed here; do NOT claim cleared items are still saved):\n${
          memoryLines || "- (none saved yet)"
        }${memoryUpdatesNote ? `\n${memoryUpdatesNote}` : ""}\n`
      : "";

  const prompt = buildPrompt(
    message,
    topic,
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
      model: MODEL,
      messages: chatMessages
    });
    aiResponse = completion?.choices?.[0]?.message?.content || "";
  } catch (err) {
    console.error("AI completion error:", err);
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

  await logActivity(db, classId, {
    message,
    topic: topic || "General Study Guidance",
    mode: continuation ? "continuation" : "tutor",
    isQuestion: classification.isQuestion,
    studentState: computedStudentState
  });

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

const VALID_CONTENT_TYPES = new Set([
  "rubric",
  "diagram",
  "lesson",
  "quiz",
  "worksheet",
  "general"
]);

function detectContentTypeFromText(message = "") {
  const lower = String(message || "").toLowerCase();
  if (/\b(rubric|grading criteria|scoring guide|scoring matrix)\b/.test(lower)) {
    return "rubric";
  }
  if (
    /\b(diagram|flowchart|flow chart|cycle|schematic|mind map|concept map|process map|visual layout|image|picture|photo)\b/.test(
      lower
    )
  ) {
    return "diagram";
  }
  if (/\b(quiz|multiple choice|test|exam|exit ticket)\b/.test(lower)) {
    return "quiz";
  }
  if (/\b(worksheet|practice sheet|handout|exercises)\b/.test(lower)) {
    return "worksheet";
  }
  if (/\b(lesson plan|lesson)\b/.test(lower)) {
    return "lesson";
  }
  return "general";
}

function cleanKeywordFallback(message = "") {
  return String(message || "")
    .replace(
      /\b(show me|give me|find me|find|look up|search for|search|can you|please|an image of|a picture of|a photo of|a diagram of|image of|picture of|photo of)\b/gi,
      " "
    )
    .replace(/\s+/g, " ")
    .trim();
}

function isAffirmativeReply(message = "") {
  return /^(yes|yeah|yep|yup|sure|ok|okay|please do|go ahead|do it)\b/i.test(
    String(message || "").trim()
  );
}

function getPreviousSearchTopic(history = []) {
  for (let i = history.length - 1; i >= 0; i--) {
    const entry = history[i];
    if (
      entry?.role === "ai" &&
      /(No Matching Open Image Found|No Matching Reference Found)/i.test(
        String(entry?.text || "")
      )
    ) {
      const match = String(entry.text).match(/for\s+<strong>(.*?)<\/strong>/i);
      if (match && match[1]) return match[1].replace(/<[^>]+>/g, "").trim();
    }
    if (entry?.role === "teacher" && !isAffirmativeReply(entry?.text || "")) {
      return String(entry.text || "").trim();
    }
  }
  return "";
}

async function planTeacherContentRequest(
  message = "",
  explicitContentType = "",
  subjectHint = "",
  hasExistingDocument = false,
  history = []
) {
  const normalizedExplicit = String(explicitContentType || "")
    .trim()
    .toLowerCase();
  const validExplicit = VALID_CONTENT_TYPES.has(normalizedExplicit)
    ? normalizedExplicit
    : "";

  const text = String(message || "").trim();
  const lastAiText =
    [...history].reverse().find((m) => m?.role === "ai")?.text || "";
  const isAnsweringSearchFallback =
    /(No Matching Open Image Found|No Matching Reference Found)/i.test(lastAiText) &&
    isAffirmativeReply(text);

  if (isAnsweringSearchFallback) {
    const priorTopic = getPreviousSearchTopic(history);
    return {
      action: "generate",
      searchQuery: "",
      language: "English",
      contentType: validExplicit || detectContentTypeFromText(priorTopic || text),
      effectivePrompt: priorTopic
        ? `Generate a clear custom classroom resource for: ${priorTopic}`
        : text
    };
  }

  const asksForImageOrVisual =
    /\b(image|picture|photo|photograph|illustration|diagram|chart|map|visual)\b/i.test(
      text
    );
  const asksForDocumentOrReference =
    /\b(rubric|reference|references|document|pdf|syllabus|standard|standards|regents|article|source|sources)\b/i.test(
      text
    ) && !/\b(generate|create|make|build|draft|write)\b/i.test(text);

  const explicitlyWantsCreation =
    /\b(generate|create|make|build|design|draft|write|custom|from scratch)\b/i.test(
      text
    );

  if (
    validExplicit &&
    validExplicit !== "diagram" &&
    validExplicit !== "general" &&
    !asksForImageOrVisual &&
    !asksForDocumentOrReference
  ) {
    return {
      action: "generate",
      searchQuery: "",
      language: "English",
      contentType: validExplicit,
      effectivePrompt: text
    };
  }

  try {
    const completion = await ai.chat.completions.create({
      model: MODEL,
      temperature: 0,
      messages: [
        {
          role: "system",
          content: `You are the routing planner for EDUAI Teacher Content Studio.
Read the teacher's message and decide what should happen:
- "action":
  - Use "search_image" when looking up an existing photo, diagram, chart, map, or visual reference (and NOT explicitly asking to generate/create a custom one).
  - Use "search_document" when looking up an existing rubric, reference guide, standard, or text reference (and NOT explicitly asking to generate/create a custom one).
  - Use "generate" when asked to generate, create, make, build, design, draft, or write custom classroom material, or when updating an existing document unless clearly asking to look up a reference.
- "searchQuery": Concise 2-6 word search query stripped of filler words. Do NOT force "${subjectHint || "general"}" onto the query if the user explicitly asked for a different subject.
- "language": Requested language for results (default "English" unless another language is explicitly requested).
- "contentType": one of "rubric", "diagram", "lesson", "quiz", "worksheet", "general".

Reply ONLY with valid JSON:
{"action":"search_image"|"search_document"|"generate","searchQuery":"...","language":"English","contentType":"rubric|diagram|lesson|quiz|worksheet|general"}`
        },
        {
          role: "user",
          content: JSON.stringify({
            message: text,
            explicitContentType: validExplicit || null,
            activeTabSubject: subjectHint || null,
            hasExistingDocument
          })
        }
      ]
    });

    const parsed = parseJsonObject(completion.choices?.[0]?.message?.content || "");
    if (parsed && typeof parsed === "object") {
      const plannedType = VALID_CONTENT_TYPES.has(
        String(parsed.contentType || "").toLowerCase()
      )
        ? String(parsed.contentType).toLowerCase()
        : validExplicit || detectContentTypeFromText(text);

      const plannedQuery = String(parsed.searchQuery || "")
        .replace(/^["']|["']$/g, "")
        .trim();
      const plannedLang = String(parsed.language || "English").trim() || "English";

      if (
        (parsed.action === "search_image" || parsed.action === "search_document") &&
        !explicitlyWantsCreation
      ) {
        return {
          action: parsed.action,
          searchQuery: plannedQuery || cleanKeywordFallback(text) || text,
          language: plannedLang,
          contentType: plannedType,
          effectivePrompt: text
        };
      }

      return {
        action: "generate",
        searchQuery: "",
        language: plannedLang,
        contentType: plannedType,
        effectivePrompt: text
      };
    }
  } catch (err) {
    console.error("Content request planning fallback:", err);
  }

  if (asksForImageOrVisual && !explicitlyWantsCreation) {
    return {
      action: "search_image",
      searchQuery: cleanKeywordFallback(text) || text,
      language: "English",
      contentType: validExplicit || detectContentTypeFromText(text),
      effectivePrompt: text
    };
  }

  if (asksForDocumentOrReference && !explicitlyWantsCreation) {
    return {
      action: "search_document",
      searchQuery: cleanKeywordFallback(text) || text,
      language: "English",
      contentType: validExplicit || detectContentTypeFromText(text),
      effectivePrompt: text
    };
  }

  return {
    action: "generate",
    searchQuery: "",
    language: "English",
    contentType: validExplicit || detectContentTypeFromText(text),
    effectivePrompt: text
  };
}

function formatImageReferenceHtml(query, matches) {
  const cards = matches
    .slice(0, 2)
    .map((item) => {
      const safeTitle = escapeHtml(item.title || query);
      const safeImg = escapeHtml(item.imageUrl);
      const safeSource = escapeHtml(item.sourceUrl);
      const safeDomain = escapeHtml(item.sourceDomain || "Web Source");

      const attributionHtml = safeSource
        ? `<p class="eduai-reference-source">Source: <a href="${safeSource}" target="_blank" rel="noopener noreferrer">${safeDomain}</a></p>`
        : `<p class="eduai-reference-source">Source: ${safeDomain}</p>`;

      return `
<figure class="eduai-reference-card">
  <img src="${safeImg}" alt="${safeTitle}" loading="lazy" />
  <figcaption class="eduai-reference-caption">${safeTitle}</figcaption>
  ${attributionHtml}
</figure>
      `.trim();
    })
    .join("\n");

  return `
<h2>Reference Visuals: ${escapeHtml(query)}</h2>
<p>Open-licensed reference images matching your lookup. Open the source link to view the original page and verify classroom fit.</p>
<div class="eduai-reference-grid">
${cards}
</div>
  `.trim();
}

function formatDocumentReferenceHtml(query, docs) {
  const itemsHtml = docs
    .map((doc) => {
      const safeTitle = escapeHtml(doc.title || query);
      const safeSummary = escapeHtml(doc.summary || "");
      const safeUrl = escapeHtml(doc.url || "");
      const safeDomain = escapeHtml(doc.sourceDomain || "Reference");
      const linkPart = safeUrl
        ? ` — <a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${safeDomain}</a>`
        : ` (${safeDomain})`;

      return `
<li>
  <strong>${safeTitle}</strong>${linkPart}
  ${safeSummary ? `<p>${safeSummary}</p>` : ""}
</li>
      `.trim();
    })
    .join("\n");

  return `
<h2>Reference Documents: ${escapeHtml(query)}</h2>
<p>Reference entries found for your lookup. Open any source link below or reply <strong>yes</strong> to generate a custom classroom draft instead.</p>
<ul>
${itemsHtml}
</ul>
  `.trim();
}

function getFormatInstructions(contentType) {
  switch (contentType) {
    case "rubric":
      return `
SPECIALIZED RUBRIC FORMAT:
- Start with a clean custom header block using <div class="eduai-rubric-sheet"> containing a <div class="eduai-rubric-header"> with:
  - <h2> for the custom classroom rubric title (clearly labeled as a custom classroom rubric, never an official exam/state/district document)
  - A concise <p class="eduai-rubric-meta"> line showing Course/Subject, Assessment Type, and Scoring Scale
- Follow immediately with an HTML <table> using <thead>, <tbody>, <tr>, <th>, and <td>.
- Put "Criteria" in the first column on the left and scoring levels across the top header row from highest to lowest (e.g., Level 4 / Exemplary, Level 3 / Proficient, Level 2 / Developing, Level 1 / Beginning).
- Each row represents one evaluation criterion with a bold criterion title and brief scope note in the first column, and 2-3 concise <li> bullet points inside each score cell.
- Close the </div> after the <table>.`;
    case "diagram":
      return `
SPECIALIZED DIAGRAM FORMAT:
- Include a clean, self-contained inline <svg viewBox="0 0 800 320" width="100%" xmlns="[http://www.w3.org/2000/svg](http://www.w3.org/2000/svg)"> diagram representing the requested concept or process.
- LAYOUT RULES (MANDATORY so text never overlaps or clips):
  - Place boxes in a single horizontal row (or 2 clean rows max) with at least 36px of gap between boxes.
  - Every <rect> box must be at least width="170" height="64" rx="10".
  - Put ONLY 1–3 short words per <text> label, font-size="14", text-anchor="middle", dominant-baseline="middle", centered at the exact midpoint (x + width/2, y + height/2) of its box.
  - Connect boxes with clean <line> arrows outside the boxes—never draw lines or circles across text.
- Accompany the <svg> with a concise <h2> title and short <p> explanation.`;
    case "quiz":
      return `
SPECIALIZED QUIZ FORMAT:
- Structure clearly with numbered questions, answer choices where appropriate, and a clearly separated Answer Key section at the end.`;
    case "worksheet":
      return `
SPECIALIZED WORKSHEET FORMAT:
- Organize into clear guided practice sections with fillable lines/prompts and a brief teacher notes or answer key section at the end.`;
    case "lesson":
      return `
SPECIALIZED LESSON PLAN FORMAT:
- Include clear sections for Objective, Materials, Warm-Up / Hook, Guided Instruction, Student Activity, and Assessment.`;
    default:
      return `
GENERAL DOCUMENT FORMAT:
- Use clear headings, concise paragraphs, and structured lists where helpful.`;
  }
}

export async function generateTeacherDocument({
  message,
  currentDocument = "",
  history = [],
  contentType = "",
  classId = "",
  behaviorSettings = null
}) {
  const globalMemory = await getGlobalMemory();

  if (!globalMemory.firstTimeTeacherContentChat) {
    await updateGlobalMemory({ firstTimeTeacherContentChat: true });
    return {
      html: `
<h2>Welcome to the EDUAI Content Chat!</h2>
<p>This tool helps you find reference visuals, look up reference sources, or generate custom lessons, worksheets, quizzes, rubrics, and diagrams.</p>
<p>Ask to look up a reference visual or document, or describe a custom classroom resource you'd like to create.</p>
      `.trim(),
      contentType: "general",
      mode: "document",
      docAction: "new"
    };
  }

  const subjectHint = inferClassSubject(classId);
  const hasExistingDocument = Boolean(currentDocument && currentDocument.trim());
  const plan = await planTeacherContentRequest(
    message,
    contentType,
    subjectHint,
    hasExistingDocument,
    history
  );
  const resolvedType = plan.contentType;
  const promptToUse = plan.effectivePrompt || message;
  const isSearchAction =
    plan.action === "search_image" || plan.action === "search_document";
  const docAction = isSearchAction
    ? "new"
    : hasExistingDocument
    ? "update"
    : "new";

  if (plan.action === "search_document") {
    const queryToUse = plan.searchQuery || cleanKeywordFallback(message) || message;
    const docs = await searchReferenceDocuments(queryToUse, {
      language: plan.language || "English",
      count: 3
    });

    if (docs.length > 0) {
      return {
        html: formatDocumentReferenceHtml(queryToUse, docs),
        contentType: resolvedType,
        mode: "document_search",
        docAction: "new",
        sources: docs.map((d) => ({
          title: d.title,
          url: d.url,
          domain: d.sourceDomain
        }))
      };
    }

    return {
      html: `
<h2>No Matching Reference Found</h2>
<p>I searched free reference sources for <strong>${escapeHtml(
        queryToUse
      )}</strong>, and didn't find a direct match.</p>
<p>Would you like me to <strong>generate a custom classroom resource</strong> for this topic instead? (Generated materials are labeled as custom classroom drafts rather than official documents.)</p>
      `.trim(),
      contentType: resolvedType,
      mode: "search_fallback",
      docAction: "new"
    };
  }

  if (plan.action === "search_image") {
    const queryToUse = plan.searchQuery || cleanKeywordFallback(message) || message;
    const matches = await searchWebImages(queryToUse, {
      count: 2,
      language: plan.language || "English"
    });

    if (matches.length > 0) {
      return {
        html: formatImageReferenceHtml(queryToUse, matches),
        contentType: resolvedType,
        mode: "image_search",
        docAction: "new",
        sources: matches.map((m) => ({
          title: m.title,
          url: m.sourceUrl,
          domain: m.sourceDomain
        }))
      };
    }

    return {
      html: `
<h2>No Matching Open Image Found</h2>
<p>I searched open image catalogs for <strong>${escapeHtml(
        queryToUse
      )}</strong>, and didn't find a matching open-licensed image in ${escapeHtml(
        plan.language || "English"
      )}.</p>
<p>Would you like me to <strong>generate a custom classroom resource or visual</strong> for this topic instead? (Generated materials are labeled as custom classroom drafts rather than official documents.)</p>
      `.trim(),
      contentType: resolvedType,
      mode: "search_fallback",
      docAction: "new"
    };
  }

  const formatRules = getFormatInstructions(resolvedType);
  const authenticityRule =
    "NEVER label, brand, or present AI-generated content as an official exam, state, district, or government document; always treat generated items as custom classroom resources.";

  const systemPrompt =
    docAction === "update"
      ? `You are an EDUAI curriculum assistant.
ALWAYS output clean HTML only.
Use <h2>, <h3>, <p>, <ul>, <li>, <strong>, and when appropriate <table> or <svg>.
Do NOT use markdown code fences.
${authenticityRule}
${subjectHint ? `Class subject context: ${subjectHint}.\n` : ""}${formatRules}
You are updating or extending an existing classroom document. Preserve existing sections unless asked to simplify or revise them, and integrate the teacher's requested change cleanly into the full HTML document.`
      : `You are an EDUAI curriculum assistant.
ALWAYS output clean HTML only.
Use <h2>, <h3>, <p>, <ul>, <li>, <strong>, and when appropriate <table> or <svg>.
Do NOT use markdown code fences.
${authenticityRule}
${subjectHint ? `Class subject context: ${subjectHint}.\n` : ""}${formatRules}
Create a complete, well-structured HTML classroom document for the teacher's requested topic.`;

  const messages = [
    { role: "system", content: systemPrompt },
    ...history.slice(-6).map((m) => ({
      role: m.role === "teacher" ? "user" : "assistant",
      content: m.text
    }))
  ];

  if (docAction === "update") {
    messages.push({
      role: "system",
      content: `[EXISTING DOCUMENT]:\n${currentDocument}\n\nUpdate or append to this document according to the teacher's request and return the complete HTML.`
    });
  }

  messages.push({ role: "user", content: promptToUse });

  let htmlReply = "";
  try {
    const completion = await ai.chat.completions.create({
      model: MODEL,
      messages,
      temperature: 0.4
    });
    htmlReply = (completion?.choices?.[0]?.message?.content || "").trim();
  } catch (err) {
    console.error("Teacher document AI error:", err);
    htmlReply = "<p>Sorry, the document engine encountered an issue.</p>";
  }

  htmlReply = htmlReply
    .replace(/^```html/i, "")
    .replace(/^```/, "")
    .replace(/```$/, "")
    .trim();

  return {
    html: htmlReply,
    contentType: resolvedType,
    mode: "document",
    docAction
  };
}