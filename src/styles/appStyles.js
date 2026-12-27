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

export function resizeTextarea(el, maxHeight = 140) {
  if (!el) return;
  el.style.height = "auto";
  const nextHeight = Math.min(el.scrollHeight, maxHeight);
  el.style.height = `${Math.max(nextHeight, 20)}px`;
  el.style.overflowY = el.scrollHeight > maxHeight ? "auto" : "hidden";
}

export const appStyles = {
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
    padding: "24px 28px 24px",
    display: "flex",
    flexDirection: "column",
    boxSizing: "border-box"
  },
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
  pageHeader: {
    marginBottom: "20px"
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
  messageRow: {
    backgroundColor: colors.bgElevated,
    border: `1px solid ${colors.borderSubtle}`,
    borderRadius: spacing.radiusMd,
    padding: "12px 16px",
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
  composerBox: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "12px",
    width: "fit-content",
    maxWidth: "100%",
    backgroundColor: colors.bgElevated,
    border: `1px solid ${colors.borderStrong}`,
    borderRadius: "18px",
    padding: "4px 6px 4px 14px",
    marginTop: "auto",
    marginLeft: "auto",
    marginRight: "auto",
    marginBottom: "6px",
    position: "sticky",
    bottom: "10px",
    zIndex: 10,
    boxShadow: "0 10px 24px rgba(0, 0, 0, 0.35)",
    boxSizing: "border-box"
  },
  inputField: {
    flex: "0 1 auto",
    width: "min(360px, 60vw)",
    minWidth: "200px",
    height: "20px",
    minHeight: "20px",
    margin: 0,
    backgroundColor: "transparent",
    border: "none",
    outline: "none",
    color: colors.textPrimary,
    fontSize: typography.bodySm,
    fontFamily: typography.fontSans,
    lineHeight: "20px",
    padding: 0,
    resize: "none",
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    wordBreak: "break-word",
    overflowY: "hidden",
    boxSizing: "border-box"
  },
  primaryButton: {
    width: "28px",
    height: "28px",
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