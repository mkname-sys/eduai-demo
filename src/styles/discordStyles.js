// src/styles/discordStyles.js — MODERN DARK STUDENT UI THEME
const styles = {
  discordWrapper: {
    display: "flex",
    width: "100%",
    height: "100vh",
    background: "#09090b",
    color: "#f4f4f5",
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    overflow: "hidden",
    boxSizing: "border-box"
  },

  serverSidebar: {
    width: "68px",
    background: "#0c0d10",
    borderRight: "1px solid #1f2229",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    paddingTop: "14px",
    gap: "10px",
    flexShrink: 0
  },

  eduaiLogo: {
    fontSize: "16px",
    cursor: "pointer",
    background: "#15171c",
    border: "1px solid #242832",
    width: "42px",
    height: "42px",
    borderRadius: "12px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    color: "#f4f4f5",
    transition: "all 0.2s ease"
  },

  divider: {
    width: "28px",
    borderBottom: "1px solid #1f2229",
    margin: "2px 0"
  },

  serverIcon: {
    width: "42px",
    height: "42px",
    fontSize: "14px",
    fontWeight: "600",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
    transition: "all 0.18s ease",
    background: "#15171c",
    color: "#a1a1aa",
    border: "1px solid #23262f",
    borderRadius: "999px"
  },

  channelSidebar: {
    width: "248px",
    background: "#0e1014",
    borderRight: "1px solid #1f2229",
    display: "flex",
    flexDirection: "column",
    padding: "16px 12px",
    position: "relative",
    flexShrink: 0,
    boxSizing: "border-box"
  },

  serverTitle: {
    margin: 0,
    fontSize: "15px",
    fontWeight: "600",
    color: "#ffffff",
    letterSpacing: "-0.01em"
  },

  serverSubtitle: {
    margin: "4px 0 12px 0",
    fontSize: "12px",
    color: "#71717a"
  },

  channelGroup: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
    marginTop: "10px"
  },

  channelItem: {
    padding: "9px 10px",
    borderRadius: "8px",
    fontSize: "13.5px",
    color: "#9ca3af",
    cursor: "pointer",
    fontWeight: "500",
    transition: "background 0.18s ease, color 0.18s ease"
  },

  userFooter: {
    position: "absolute",
    bottom: 0,
    left: 0,
    width: "100%",
    background: "#12141a",
    borderTop: "1px solid #1f2229",
    padding: "10px 14px",
    display: "flex",
    alignItems: "center",
    gap: "10px",
    boxSizing: "border-box"
  },

  avatar: {
    width: "28px",
    height: "28px",
    fontSize: "12px",
    background: "#27272a",
    border: "1px solid #3f3f46",
    borderRadius: "999px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontWeight: "600",
    color: "#ffffff",
    flexShrink: 0
  },

  chatViewport: {
    flex: 1,
    background: "#09090b",
    display: "flex",
    flexDirection: "column",
    minHeight: 0,
    position: "relative"
  },

  topAppBar: {
    height: "52px",
    borderBottom: "1px solid #1b1e26",
    background: "#09090b",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "0 20px",
    color: "#f4f4f5",
    flexShrink: 0
  },

  messageBox: {
    flex: 1,
    minHeight: 0,
    overflowY: "auto",
    padding: "24px 28px",
    display: "flex",
    flexDirection: "column",
    gap: "18px"
  },

  sectionDivider: {
    textAlign: "center",
    color: "#71717a",
    fontSize: "12px",
    margin: "6px 0"
  },

  discordMessageRow: {
    display: "flex",
    gap: "14px",
    alignItems: "flex-start",
    animation: "fadeIn 0.25s ease"
  },

  msgAvatar: {
    width: "34px",
    height: "34px",
    fontSize: "12px",
    borderRadius: "999px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontWeight: "600",
    color: "#ffffff",
    background: "#14171f",
    border: "1px solid #272a33",
    flexShrink: 0
  },

  msgMetaRow: {
    display: "flex",
    alignItems: "center",
    gap: "8px"
  },

  msgAuthor: {
    color: "#f4f4f5",
    fontWeight: "600",
    fontSize: "14px"
  },

  msgTime: {
    color: "#71717a",
    fontSize: "12px"
  },

  msgBubble: {
    background: "#16181f",
    border: "1px solid #222630",
    padding: "11px 15px",
    borderRadius: "12px",
    marginTop: "5px",
    fontSize: "14.5px",
    lineHeight: "1.5",
    color: "#f4f4f5",
    maxWidth: "680px",
    whiteSpace: "pre-line",
    overflowWrap: "anywhere",
    wordBreak: "break-word",
    animation: "slideUp 0.2s ease"
  },

  msgBubbleAI: {
    background: "#101217",
    border: "1px solid #1e222b",
    padding: "11px 15px",
    borderRadius: "12px",
    marginTop: "5px",
    fontSize: "14.5px",
    lineHeight: "1.5",
    color: "#e4e4e7",
    maxWidth: "680px",
    whiteSpace: "pre-line",
    overflowWrap: "anywhere",
    wordBreak: "break-word",
    animation: "slideUp 0.2s ease"
  },

  typingDots: {
    display: "flex",
    gap: "5px",
    marginTop: "8px"
  },

  typingDot: {
    width: "6px",
    height: "6px",
    background: "#a1a1aa",
    borderRadius: "50%",
    animation: "typingBlink 1.4s infinite ease-in-out"
  },

  inputContainer: {
    padding: "14px 24px",
    borderTop: "1px solid #1b1e26",
    background: "#09090b",
    flexShrink: 0
  },

  discordInput: {
    width: "100%",
    minHeight: "48px",
    background: "#12141a",
    border: "1px solid #242832",
    borderRadius: "20px",
    padding: "12px 18px",
    color: "#ffffff",
    fontSize: "14px",
    lineHeight: "1.45",
    outline: "none",
    boxSizing: "border-box",
    resize: "none",
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    wordBreak: "break-word",
    overflowY: "hidden"
  },

  scrollButton: {
    position: "absolute",
    bottom: "86px",
    right: "28px",
    background: "#181a20",
    color: "#ffffff",
    border: "1px solid #2c303a",
    borderRadius: "999px",
    width: "38px",
    height: "38px",
    fontSize: "17px",
    cursor: "pointer",
    boxShadow: "0 4px 14px rgba(0, 0, 0, 0.5)",
    transition: "transform 0.2s ease",
    zIndex: 10
  },

  emptyState: {
    flex: 1,
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    maxWidth: "720px",
    width: "100%",
    margin: "0 auto",
    gap: "18px"
  },

  emptyTitle: {
    margin: 0,
    fontSize: "28px",
    fontWeight: "600",
    color: "#ffffff",
    letterSpacing: "-0.02em"
  },

  emptySubtitle: {
    margin: "6px 0 0 0",
    fontSize: "14px",
    color: "#71717a"
  },

  promptRow: {
    display: "flex",
    flexWrap: "wrap",
    gap: "10px"
  },

  promptChip: {
    background: "#12141a",
    color: "#d4d4d8",
    border: "1px solid #242832",
    borderRadius: "999px",
    padding: "8px 14px",
    fontSize: "13px",
    cursor: "pointer"
  },

  composerBar: {
    display: "flex",
    alignItems: "flex-end",
    gap: "10px",
    maxWidth: "860px",
    margin: "0 auto",
    background: "#12141a",
    border: "1px solid #242832",
    borderRadius: "20px",
    padding: "6px 8px 6px 18px"
  },

  composerInput: {
    flex: 1,
    minWidth: 0,
    background: "transparent",
    border: "none",
    color: "#ffffff",
    fontSize: "14px",
    lineHeight: "1.45",
    padding: "8px 0",
    outline: "none",
    resize: "none",
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    wordBreak: "break-word",
    overflowY: "hidden"
  },

  sendButton: {
    width: "34px",
    height: "34px",
    borderRadius: "999px",
    border: "none",
    fontWeight: "700",
    fontSize: "15px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    alignSelf: "flex-end"
  }
};

export default styles;