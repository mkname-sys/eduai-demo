// src/styles/appStyles.js
export const colors = {
  bgSidebar: "#0D0D0F",
  bgWorkspace: "#141417",
  bgElevated: "#1E1E22",
  bgHover: "#26262C",
  borderSubtle: "#2B2B30",
  borderStrong: "#3F3F46",
  textPrimary: "#F4F4F6",
  textSecondary: "#A1A1AA",
  textMuted: "#71717A",
  accentPrimary: "#FAFAFA",
  accentHover: "#E4E4E7",
  accentText: "#0D0D0F",
  statusGood: "#34D399",
  statusWarn: "#FBBF24",
  statusBad: "#F87171"
};

export const typography = {
  fontSans:
    'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  fontMono:
    'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  titleXl: "28px",
  titleLg: "22px",
  titleMd: "16px",
  body: "14px",
  bodySm: "13px",
  caption: "12px"
};

export const spacing = {
  sidebarWidth: "260px",
  contentMaxWidth: "100%",
  radiusSm: "8px",
  radiusMd: "12px",
  radiusLg: "18px",
  radiusPill: "9999px"
};

export function resizeTextarea(el, maxHeight = 160) {
  if (!el) return;
  el.style.height = "auto";
  const nextHeight = Math.min(el.scrollHeight, maxHeight);
  el.style.height = `${Math.max(nextHeight, 24)}px`;
  el.style.overflowY = el.scrollHeight > maxHeight ? "auto" : "hidden";
}

export const appStyles = {
  // Shell & Sidebar Layout
  shell: {
    display: "flex",
    height: "100dvh",
    width: "100%",
    padding: "0",
    gap: "0",
    backgroundColor: colors.bgWorkspace,
    color: colors.textPrimary,
    fontFamily: typography.fontSans,
    boxSizing: "border-box",
    overflow: "hidden"
  },
  sidebar: {
    width: spacing.sidebarWidth,
    height: "100%",
    alignSelf: "stretch",
    backgroundColor: colors.bgSidebar,
    borderRight: `1px solid ${colors.borderSubtle}`,
    borderRadius: "0",
    padding: "20px 14px",
    display: "flex",
    flexDirection: "column",
    gap: "12px",
    flexShrink: 0,
    overflowY: "auto",
    boxSizing: "border-box"
  },
  workspaceScroll: {
    flex: 1,
    minWidth: 0,
    height: "100%",
    overflowY: "auto",
    overflowX: "hidden",
    backgroundColor: colors.bgWorkspace
  },
  workspaceInner: {
    width: "100%",
    maxWidth: spacing.contentMaxWidth,
    minHeight: "100%",
    margin: "0 auto",
    padding: "28px 28px 28px",
    display: "flex",
    flexDirection: "column",
    boxSizing: "border-box"
  },

  // Navigation & History
  brandTitle: {
    color: colors.textPrimary,
    fontSize: typography.titleMd,
    fontWeight: 600,
    letterSpacing: "-0.01em",
    margin: 0
  },
  classBadge: {
    display: "inline-block",
    fontSize: typography.caption,
    fontFamily: typography.fontMono,
    color: colors.textSecondary,
    backgroundColor: colors.bgElevated,
    border: `1px solid ${colors.borderSubtle}`,
    borderRadius: spacing.radiusSm,
    padding: "4px 8px",
    marginTop: "6px"
  },
  navList: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
    marginTop: "8px"
  },
  navItem: {
    color: colors.textSecondary,
    textDecoration: "none",
    padding: "9px 12px",
    borderRadius: spacing.radiusSm,
    fontSize: typography.body,
    fontWeight: 500,
    backgroundColor: "transparent",
    border: "1px solid transparent",
    transition: "background-color 0.15s ease, color 0.15s ease"
  },
  navItemActive: {
    color: colors.textPrimary,
    backgroundColor: colors.bgElevated,
    border: `1px solid ${colors.borderSubtle}`
  },
  sectionLabel: {
    fontSize: typography.caption,
    fontWeight: 600,
    color: colors.textMuted,
    textTransform: "uppercase",
    letterSpacing: "0.06em",
    marginBottom: "8px"
  },
  historySection: {
    marginTop: "14px",
    paddingTop: "14px",
    borderTop: `1px solid ${colors.borderSubtle}`
  },
  historyItem: {
    padding: "8px 12px",
    borderRadius: spacing.radiusSm,
    color: colors.textSecondary,
    fontSize: typography.bodySm,
    marginBottom: "4px",
    cursor: "pointer",
    backgroundColor: "transparent"
  },

  // Headers & Empty State
  pageHeader: {
    marginBottom: "24px"
  },
  pageTitle: {
    fontSize: typography.titleLg,
    fontWeight: 600,
    color: colors.textPrimary,
    letterSpacing: "-0.02em",
    margin: "0 0 6px 0"
  },
  pageSubtitle: {
    fontSize: typography.body,
    color: colors.textSecondary,
    margin: 0,
    lineHeight: 1.5
  },
  heroPromptHeading: {
    fontSize: typography.titleXl,
    fontWeight: 600,
    color: colors.textPrimary,
    letterSpacing: "-0.025em",
    margin: "0 0 8px 0"
  },
  suggestionGrid: {
    display: "flex",
    flexWrap: "wrap",
    gap: "8px",
    marginTop: "16px",
    marginBottom: "24px"
  },
  suggestionChip: {
    backgroundColor: colors.bgElevated,
    color: colors.textPrimary,
    border: `1px solid ${colors.borderSubtle}`,
    borderRadius: spacing.radiusPill,
    padding: "8px 14px",
    fontSize: typography.bodySm,
    fontFamily: typography.fontSans,
    cursor: "pointer"
  },

  // Surfaces, Document Canvas & Chat
  canvasBox: {
    backgroundColor: colors.bgElevated,
    border: `1px solid ${colors.borderSubtle}`,
    borderRadius: spacing.radiusMd,
    padding: "20px",
    minHeight: "220px",
    marginBottom: "16px",
    lineHeight: 1.65,
    fontSize: typography.body,
    color: colors.textPrimary
  },
  messageRow: {
    backgroundColor: colors.bgElevated,
    border: `1px solid ${colors.borderSubtle}`,
    borderRadius: spacing.radiusMd,
    padding: "14px 16px",
    marginBottom: "10px"
  },
  messageRole: {
    fontSize: typography.caption,
    fontWeight: 600,
    color: colors.textSecondary,
    marginBottom: "4px",
    textTransform: "uppercase",
    letterSpacing: "0.04em"
  },

  // Shared Auto-Expanding Composer & Textarea
  composerBox: {
    display: "flex",
    alignItems: "flex-end",
    gap: "10px",
    backgroundColor: colors.bgElevated,
    border: `1px solid ${colors.borderStrong}`,
    borderRadius: "20px",
    padding: "8px 8px 8px 18px",
    marginTop: "auto",
    marginBottom: "14px",
    position: "sticky",
    bottom: "16px",
    zIndex: 10,
    boxShadow: "0 10px 28px rgba(0, 0, 0, 0.35)"
  },
  inputField: {
    flex: 1,
    minWidth: 0,
    backgroundColor: "transparent",
    border: "none",
    outline: "none",
    color: colors.textPrimary,
    fontSize: typography.body,
    fontFamily: typography.fontSans,
    lineHeight: 1.45,
    padding: "5px 0",
    resize: "none",
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    wordBreak: "break-word",
    overflowY: "hidden"
  },
  primaryButton: {
    width: "36px",
    height: "36px",
    borderRadius: "50%",
    backgroundColor: colors.accentPrimary,
    color: colors.accentText,
    border: "none",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
    flexShrink: 0,
    padding: 0
  },
  secondaryButton: {
    backgroundColor: colors.bgElevated,
    color: colors.textPrimary,
    border: `1px solid ${colors.borderSubtle}`,
    borderRadius: spacing.radiusSm,
    padding: "7px 12px",
    fontSize: typography.bodySm,
    fontFamily: typography.fontSans,
    cursor: "pointer"
  },
  actionToolbar: {
    display: "flex",
    flexWrap: "wrap",
    gap: "8px",
    alignItems: "center"
  },

  // Analytics & Class Cards
  statsRow: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
    gap: "12px",
    marginBottom: "24px"
  },
  statCard: {
    backgroundColor: colors.bgElevated,
    border: `1px solid ${colors.borderSubtle}`,
    borderRadius: spacing.radiusMd,
    padding: "16px"
  },
  statLabel: {
    fontSize: typography.caption,
    color: colors.textSecondary,
    marginBottom: "6px"
  },
  statValue: {
    fontSize: typography.titleLg,
    fontWeight: 600,
    color: colors.textPrimary
  },
  panelSection: {
    marginBottom: "22px"
  },
  panelHeading: {
    fontSize: typography.titleMd,
    fontWeight: 600,
    color: colors.textPrimary,
    margin: "0 0 10px 0"
  },
  panelCard: {
    backgroundColor: colors.bgElevated,
    border: `1px solid ${colors.borderSubtle}`,
    borderRadius: spacing.radiusMd,
    padding: "16px"
  },
  pillTag: {
    display: "inline-flex",
    alignItems: "center",
    backgroundColor: colors.bgWorkspace,
    color: colors.textPrimary,
    border: `1px solid ${colors.borderSubtle}`,
    borderRadius: spacing.radiusPill,
    padding: "4px 10px",
    fontSize: typography.caption
  }
};