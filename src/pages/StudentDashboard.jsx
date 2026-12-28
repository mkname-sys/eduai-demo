// src/pages/StudentDashboard.jsx — MODERN DARK STUDENT HUB
import { useState, useEffect, useRef } from "react";
import { collection, getDocs } from "firebase/firestore";
import { db, auth } from "../firebase";
import { onAuthStateChanged } from "firebase/auth";
import styles from "../styles/discordStyles.js";
import { resizeTextarea } from "../styles/appStyles";

const FALLBACK_STUDENT_CLASSES = [
  {
    id: "period1_science",
    name: "Science — Period 1",
    subject: "Science",
    shortName: "S"
  },
  {
    id: "period2_math",
    name: "Math — Period 2",
    subject: "Math",
    shortName: "M"
  },
  {
    id: "period3_digital_imaging",
    name: "Digital Imaging — Period 3",
    subject: "Digital Imaging",
    shortName: "D"
  }
];

const QUICK_PROMPTS_BY_SUBJECT = {
  Science: [
    "Explain photosynthesis step by step",
    "Quiz me on cell division",
    "Give me a real-world example of gravity"
  ],
  Math: [
    "Help me solve a linear equation step by step",
    "Explain ratios and percentages with an example",
    "Give me a practice word problem"
  ],
  "Digital Imaging": [
    "Explain composition and rule of thirds",
    "How does color contrast affect mood?",
    "Give me a quick photo editing checklist"
  ]
};

function humanizeClassId(raw = "") {
  const lower = String(raw).toLowerCase();
  if (lower.includes("science")) return "Science — Period 1";
  if (lower.includes("math")) return "Math — Period 2";
  if (lower.includes("digital_imaging") || lower.includes("imaging")) {
    return "Digital Imaging — Period 3";
  }
  return String(raw)
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function inferSubject(cls = {}) {
  const rawSubject = String(cls.subject || "").trim();
  if (rawSubject && rawSubject.toLowerCase() !== "ecosystem hub") {
    return rawSubject;
  }
  const combined = `${cls.id || ""} ${cls.name || ""}`.toLowerCase();
  if (combined.includes("science")) return "Science";
  if (combined.includes("math")) return "Math";
  if (combined.includes("digital_imaging") || combined.includes("imaging")) {
    return "Digital Imaging";
  }
  return rawSubject || "Classroom";
}

function getClassShortName(cls = {}, resolvedSubject = "") {
  const explicit = String(cls.shortName || "").trim();
  if (/^[a-z0-9]$/i.test(explicit)) {
    return explicit.toUpperCase();
  }
  if (resolvedSubject && resolvedSubject.toLowerCase() !== "classroom") {
    return resolvedSubject.charAt(0).toUpperCase();
  }
  const stripped = String(cls.name || cls.id || "")
    .replace(/^period\s*\d+\s*[-—:]*\s*/i, "")
    .trim();
  const match = stripped.match(/[a-z0-9]/i);
  return match ? match[0].toUpperCase() : "C";
}

function formatTime() {
  const now = new Date();
  return now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatDate() {
  const now = new Date();
  return now.toDateString();
}

export default function StudentDashboard() {
  const [classes, setClasses] = useState([]);
  const [activeClass, setActiveClass] = useState(null);
  const [messages, setMessages] = useState({});
  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [loading, setLoading] = useState(true);
  const [showScrollButton, setShowScrollButton] = useState(false);

  const chatRef = useRef(null);
  const textareaRef = useRef(null);

  const [studentId] = useState(() => {
    let id = localStorage.getItem("studentId");
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem("studentId", id);
    }
    return id;
  });

  useEffect(() => {
    resizeTextarea(textareaRef.current, 160);
  }, [input, loading, activeClass?.id]);

  useEffect(() => {
    if (chatRef.current) {
      chatRef.current.scrollTop = chatRef.current.scrollHeight;
    }
  }, [messages, activeClass, isTyping]);

  useEffect(() => {
    let resolved = false;

    const applyClasses = (rawList = []) => {
      const mapById = new Map();

      for (const fallback of FALLBACK_STUDENT_CLASSES) {
        mapById.set(fallback.id, fallback);
      }

      rawList.forEach((cls) => {
        const subject = inferSubject(cls);
        const displayName =
          cls.name && cls.name !== cls.id
            ? cls.name
            : humanizeClassId(cls.name || cls.id);
        mapById.set(cls.id, {
          ...cls,
          name: displayName,
          subject,
          shortName: getClassShortName(cls, subject)
        });
      });

      const merged = Array.from(mapById.values());
      setClasses(merged);
      setActiveClass((prev) => {
        if (!prev) return merged[0] || null;
        return merged.find((c) => c.id === prev.id) || merged[0] || null;
      });
      setLoading(false);
    };

    const fallbackTimer = setTimeout(() => {
      if (!resolved) {
        resolved = true;
        applyClasses(FALLBACK_STUDENT_CLASSES);
      }
    }, 1000);

    const unsubscribe = onAuthStateChanged(auth, async () => {
      try {
        const classRef = collection(db, "classes");
        const snap = await getDocs(classRef);
        const list = snap.docs.map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data()
        }));

        if (list.length > 0) {
          resolved = true;
          clearTimeout(fallbackTimer);
          applyClasses(list);
        }
      } catch (err) {
        console.error("Firebase read blocked or empty:", err);
      }
    });

    return () => {
      unsubscribe();
      clearTimeout(fallbackTimer);
    };
  }, []);

  const submitQuestion = async (rawText) => {
    const userText = String(rawText || "").trim();
    if (!userText || isTyping || !activeClass) return;

    const currentClassId = activeClass.id;
    const currentChatHistory = messages[currentClassId] || [];
    const timestamp = formatTime();
    const date = formatDate();

    const updatedHistory = [
      ...currentChatHistory,
      { sender: "user", text: userText, time: timestamp, date }
    ];

    setMessages((prev) => ({ ...prev, [currentClassId]: updatedHistory }));
    setInput("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "24px";
    }
    setIsTyping(true);

    try {
      const response = await fetch(
        "https://eduai-api-iifp.onrender.com/student-ai",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: userText,
            studentId,
            classId: currentClassId,
            classSubject: activeClass.subject
          })
        }
      );

      if (!response.ok) throw new Error("Server engine drop");
      const data = await response.json();

      const aiTimestamp = formatTime();
      const aiDate = formatDate();

      setMessages((prev) => ({
        ...prev,
        [currentClassId]: [
          ...updatedHistory,
          { sender: "ai", text: data.reply, time: aiTimestamp, date: aiDate }
        ]
      }));
    } catch (err) {
      console.error("Tutor communication drop:", err);
      const aiTimestamp = formatTime();
      const aiDate = formatDate();
      setMessages((prev) => ({
        ...prev,
        [currentClassId]: [
          ...updatedHistory,
          {
            sender: "ai",
            text: "Error: Could not reach tutor rules channel.",
            time: aiTimestamp,
            date: aiDate
          }
        ]
      }));
    } finally {
      setIsTyping(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submitQuestion(input);
    }
  };

  const handleScroll = () => {
    if (!chatRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = chatRef.current;
    setShowScrollButton(scrollTop + clientHeight < scrollHeight - 50);
  };

  useEffect(() => {
    const el = chatRef.current;
    if (!el) return;
    el.addEventListener("scroll", handleScroll);
    return () => el.removeEventListener("scroll", handleScroll);
  }, [loading]);

  const scrollToBottom = () => {
    if (chatRef.current) {
      chatRef.current.scrollTo({
        top: chatRef.current.scrollHeight,
        behavior: "smooth"
      });
    }
  };

  if (loading) {
    return (
      <div
        style={{
          background: "#09090b",
          color: "#e4e4e7",
          height: "100vh",
          width: "100vw",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: "15px",
          fontFamily: "system-ui, -apple-system, sans-serif"
        }}
      >
        Syncing course channels...
      </div>
    );
  }

  const activeChatMessages = messages[activeClass?.id] || [];
  const quickPrompts =
    QUICK_PROMPTS_BY_SUBJECT[activeClass?.subject] || [
      "Help me understand this topic step by step",
      "Give me a quick practice question",
      "Summarize the key ideas"
    ];

  return (
    <div style={styles.discordWrapper}>
      {/* CLASS RAIL */}
      <div style={styles.serverSidebar}>
        <div style={styles.eduaiLogo} title="EDUAI Student Hub">
          ★
        </div>
        <div style={styles.divider} />

        {classes.map((cls) => {
          const isSelected = activeClass?.id === cls.id;
          return (
            <div
              key={cls.id}
              onClick={() => setActiveClass(cls)}
              style={{
                ...styles.serverIcon,
                borderRadius: isSelected ? "12px" : "999px",
                background: isSelected ? "#ffffff" : "#15171c",
                color: isSelected ? "#09090b" : "#a1a1aa",
                border: isSelected ? "1px solid #ffffff" : "1px solid #23262f"
              }}
              title={cls.name}
            >
              {cls.shortName}
            </div>
          );
        })}
      </div>

      {/* CHANNEL SIDEBAR */}
      <div style={styles.channelSidebar}>
        <h3 style={styles.serverTitle}>{activeClass?.name || "Select Course"}</h3>
        <p style={styles.serverSubtitle}>{activeClass?.subject || "Classroom"}</p>
        <div style={{ ...styles.divider, width: "100%", marginBottom: "10px" }} />

        <div style={{ ...styles.channelItem, background: "#1b1e26", color: "#ffffff" }}>
          🤖 EDUAI Tutor
        </div>
        <div style={{ ...styles.channelItem, opacity: 0.55, cursor: "default" }}>
          # 📢 class-announcements
        </div>
        <div style={{ ...styles.channelItem, opacity: 0.55, cursor: "default" }}>
          # 📚 study-materials
        </div>

        <div style={styles.userFooter}>
          <div style={styles.avatar}>S</div>
          <div style={{ fontSize: "13px", fontWeight: "500", color: "#e4e4e7" }}>
            Student Account
          </div>
        </div>
      </div>

      {/* MAIN CHAT */}
      <div style={styles.chatViewport}>
        <div style={styles.topAppBar}>
          <span style={{ fontWeight: "600", fontSize: "15px", color: "#f4f4f5" }}>
            🤖 EDUAI Tutor
          </span>
          <span style={{ fontSize: "12px", color: "#71717a" }}>
            {activeClass?.name}
          </span>
        </div>

        <div ref={chatRef} style={styles.messageBox}>
          {activeChatMessages.length === 0 ? (
            <div style={styles.emptyState}>
              <div>
                <h2 style={styles.emptyTitle}>What would you like to learn today?</h2>
                <p style={styles.emptySubtitle}>
                  Ask a question for {activeClass?.name} or pick a starter below.
                </p>
              </div>

              <div style={styles.promptRow}>
                {quickPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => submitQuestion(prompt)}
                    style={styles.promptChip}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div style={styles.sectionDivider}>{activeChatMessages[0].date}</div>

              {activeChatMessages.map((msg, i) => {
                const isUser = msg.sender === "user";
                const prevMsg = activeChatMessages[i - 1];
                const showDivider = prevMsg && prevMsg.date !== msg.date;

                return (
                  <div key={i}>
                    {showDivider && (
                      <div style={styles.sectionDivider}>{msg.date}</div>
                    )}

                    <div style={styles.discordMessageRow}>
                      <div
                        style={{
                          ...styles.msgAvatar,
                          background: isUser ? "#27272a" : "#14171f"
                        }}
                      >
                        {isUser ? "S" : "AI"}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={styles.msgMetaRow}>
                          <span style={styles.msgAuthor}>
                            {isUser ? "Student" : "EDUAI Assistant"}
                          </span>
                          <span style={styles.msgTime}>{msg.time || "Now"}</span>
                        </div>
                        <div style={isUser ? styles.msgBubble : styles.msgBubbleAI}>
                          {msg.text}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </>
          )}

          {isTyping && (
            <div style={{ ...styles.discordMessageRow, opacity: 0.85 }}>
              <div style={styles.msgAvatar}>AI</div>
              <div>
                <div style={styles.msgMetaRow}>
                  <span style={styles.msgAuthor}>EDUAI Assistant</span>
                </div>
                <div style={styles.typingDots}>
                  <div style={{ ...styles.typingDot, animationDelay: "0s" }} />
                  <div style={{ ...styles.typingDot, animationDelay: "0.2s" }} />
                  <div style={{ ...styles.typingDot, animationDelay: "0.4s" }} />
                </div>
              </div>
            </div>
          )}
        </div>

        {showScrollButton && (
          <button style={styles.scrollButton} onClick={scrollToBottom}>
            ↓
          </button>
        )}

        <div style={styles.inputContainer}>
          <div style={styles.composerBar}>
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                resizeTextarea(e.target, 160);
              }}
              onKeyDown={handleKeyDown}
              placeholder={`Ask EDUAI anything in ${activeClass?.subject || "class"}...`}
              style={styles.composerInput}
              disabled={isTyping}
            />
            <button
              type="button"
              onClick={() => submitQuestion(input)}
              disabled={isTyping || !input.trim()}
              style={{
                ...styles.sendButton,
                background: input.trim() && !isTyping ? "#ffffff" : "#22252e",
                color: input.trim() && !isTyping ? "#09090b" : "#71717a",
                cursor: input.trim() && !isTyping ? "pointer" : "default"
              }}
              title="Send message"
            >
              ↑
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}