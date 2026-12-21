// src/pages/AITutor.jsx
import React, { useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "../firebase";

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
    if (e.key === "Enter" && !e.shiftKey) {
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
            style={m.role === "assistant" ? { whiteSpace: "pre-line" } : undefined}
          >
            {m.text}
          </div>
        ))}
      </div>
      <div className="input-row">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask the tutor anything..."
          disabled={sending}
        />
        <button onClick={sendMessage} disabled={sending}>
          {sending ? "Sending..." : "Send"}
        </button>
      </div>
    </div>
  );
}