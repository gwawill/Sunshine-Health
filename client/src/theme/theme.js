// The "Sunshine" theme (decided 2026-12-28, see theme-preview-2-sunshine.html).
//
// Periwinkle is the main color: buttons, links, the active menu item.
// Sun gold is the accent: the sun, progress and small highlights.
// Teal means good news. Red is only for crisis and high risk.
// The same colors are in theme.css as CSS variables, for the old pages.

export const COLORS = {
  main: "#5A58E8", // periwinkle; white text on it passes the contrast check
  mainHover: "#4A48D6",
  mainSoft: "#ECEBFF",
  gold: "#F5B82E",
  goldSoft: "#FFF3D1",
  peach: "#FFE9D6",
  cream: "#FFFAF2",
  lavender: "#F1EFFF",
  teal: "#0F766E",
  tealSoft: "#E3F6F2",
  amber: "#8A5A00",
  red: "#C81E1E",
  redSoft: "#FDE8E8",
  ink: "#1F1D3D",
  muted: "#5F5C7C",
  line: "#EFE9F7",
};

export const FONTS = {
  heading: '"Nunito", system-ui, sans-serif',
  body: '"Nunito Sans", system-ui, sans-serif',
};

// Ant Design theme (ConfigProvider in index.js).
export const antdTheme = {
  token: {
    colorPrimary: COLORS.main,
    colorInfo: COLORS.main,
    colorLink: COLORS.main,
    colorSuccess: COLORS.teal,
    colorWarning: "#D97706",
    colorError: COLORS.red,
    colorTextBase: COLORS.ink,
    colorBgLayout: COLORS.cream,
    colorBorderSecondary: COLORS.line,
    fontFamily: FONTS.body,
    fontSize: 15,
    borderRadius: 12,
    borderRadiusLG: 20,
  },
  components: {
    Button: { borderRadius: 999, borderRadiusLG: 999, borderRadiusSM: 999, controlHeight: 40, fontWeight: 700 },
    Card: { borderRadiusLG: 24 },
    Modal: { borderRadiusLG: 24 },
    Table: { headerBg: COLORS.lavender, headerColor: COLORS.muted, borderRadiusLG: 20 },
    Tabs: { itemSelectedColor: COLORS.main, inkBarColor: COLORS.main },
    Tag: { borderRadiusSM: 999 },
    Input: { controlHeight: 40 },
    Select: { controlHeight: 40 },
  },
};
