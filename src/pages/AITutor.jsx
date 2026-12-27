// src/pages/AITutor.jsx
import React, { useEffect, useRef, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "../firebase";
import { appStyles as styles, resizeTextarea } from "../styles/appStyles";

const DEFAULT_SETTINGS = {
  tone: "friendly",
  strictness: "medium",
  teachingStyle: "step-by-step",
  simplicity: "middle-school",
  blockedTopics: [],
  customRules: []
};

export default function AITutor({ id, studentId }) {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(Boolean(id));
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");

  const textareaRef = useRef(null);

  useEffect(() => {
    resizeTextarea(textareaRef.current, 160);
  }, [input, loading]);

  useEffect(() => {
    if (!id) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const ref = doc(db, "classes", id);

    const unsubscribe = onSnapshot(
      ref,
      (snap) => {
        if (snap.exists() && snap.data()?.settings) {
          const activeRules = snap.data().settings;
          setSettings({
            ...DEFAULT_SETTINGS,
            ...activeRules,
            blockedTopics: activeRules.blockedTopics || [],
            customRules: activeRules.customRules || []
          });
        } else {
          setSettings(DEFAULT_SETTINGS);
        }
        setLoading(false);
      },
      (err) => {
        console.error("Failed to read config:", err);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [id]);

  const sendMessage = async () => {
    const trimmed = input.trim();
    if (!trimmed || sending) return;

    const userMsg = { role: "student", text: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
    setSending(true);

    try {
      const res = await fetch("https://eduai-api-iifp.onrender.com/student-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          studentId: studentId || "local-student",
          classId: id || "global-hub",
          classSettings: settings
        })
      });

      if (!res.ok) {
        throw new Error(`Request failed with status ${res.status}`);
      }

      const data = await res.json();

      const aiMsg = {
        role: "assistant",
        text:
          data.reply ||
          data.response ||
          "I'm sorry, I couldn't process that response from the AI network model core. Please try typing your question again!"
      };

      setMessages((prev) => [...prev, aiMsg]);
    } catch (err) {
      console.error("Tutor request failed:", err);
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: "The tutor connection had an issue. Try again in a moment."
        }
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      sendMessage();
    }
  };

  if (loading) {
    return <div>Loading tutor settings...</div>;
  }

  return (
    <div className="ai-tutor-workspace">
      <div className="messages">
        {messages.map((m, i) => (
          <div
            key={i}
            className={m.role === "student" ? "msg-student" : "msg-assistant"}
            style={{
              whiteSpace: "pre-line",
              overflowWrap: "anywhere",
              wordBreak: "break-word"
            }}
          >
            {m.text}
          </div>
        ))}
      </div>
      <div style={styles.composerBox}>
        <textarea
          ref={textareaRef}
          rows={1}
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            resizeTextarea(e.target, 160);
          }}
          onKeyDown={handleKeyDown}
          placeholder="Ask the tutor anything..."
          style={styles.inputField}
          disabled={sending}
        />
        <button
          type="button"
          style={{
            ...styles.primaryButton,
            opacity: sending || !input.trim() ? 0.5 : 1,
            cursor: sending || !input.trim() ? "not-allowed" : "pointer"
          }}
          onClick={sendMessage}
          disabled={sending || !input.trim()}
        >
          {sending ? "Sending..." : "Send"}
        </button>
      </div>
    </div>
  );
}