import type { CardFontId, CardThemeId } from "./types";

export interface CardThemeSpec {
  id: CardThemeId;
  name: string;
  tagline: string;
  bg: string;
  bgGradientEnd: string;
  panelBg: string;
  ink: string;
  inkMuted: string;
  accent: string;
  accentSoft: string;
  accentInk: string;
  border: string;
  badgeBg: string;
  badgeInk: string;
}

export const CARD_THEMES: Record<CardThemeId, CardThemeSpec> = {
  linen: {
    id: "linen",
    name: "リネン旅ノート",
    tagline: "Sanpo定番・やさしい紙とセージ",
    bg: "#f7f4ec",
    bgGradientEnd: "#efe9dc",
    panelBg: "#ffffff",
    ink: "#2d2a26",
    inkMuted: "#686259",
    accent: "#4a6b5d",
    accentSoft: "#e7f0eb",
    accentInk: "#ffffff",
    border: "#ddd4c5",
    badgeBg: "#f2ece0",
    badgeInk: "#574d3f",
  },
  film: {
    id: "film",
    name: "フィルム写真",
    tagline: "少し褪せた午後と温かな余白",
    bg: "#f3eee6",
    bgGradientEnd: "#e4dac9",
    panelBg: "#fcfaf5",
    ink: "#2c2623",
    inkMuted: "#74685e",
    accent: "#b26345",
    accentSoft: "#f6e5dc",
    accentInk: "#ffffff",
    border: "#d8cbb8",
    badgeBg: "#efe1d6",
    badgeInk: "#7a3e28",
  },
  craft: {
    id: "craft",
    name: "クラフト栞",
    tagline: "珈琲と切符が似合う落ち着いた茶",
    bg: "#ece2d0",
    bgGradientEnd: "#dfd0b7",
    panelBg: "#f7f1e5",
    ink: "#34271c",
    inkMuted: "#735f4d",
    accent: "#8a5a2b",
    accentSoft: "#ebd9c2",
    accentInk: "#ffffff",
    border: "#ccb99e",
    badgeBg: "#e3d1b7",
    badgeInk: "#523519",
  },
  night: {
    id: "night",
    name: "ナイトドライブ",
    tagline: "帰路の余韻に浸る深い藍と琥珀",
    bg: "#18202c",
    bgGradientEnd: "#223044",
    panelBg: "#243143",
    ink: "#f3f1eb",
    inkMuted: "#b6c2d1",
    accent: "#e5b869",
    accentSoft: "#344257",
    accentInk: "#18202c",
    border: "#3b4c63",
    badgeBg: "#2e3d52",
    badgeInk: "#f4d69c",
  },
  mint: {
    id: "mint",
    name: "海風ミント",
    tagline: "サイクリングと潮風を感じる爽やかさ",
    bg: "#edf6f4",
    bgGradientEnd: "#dceee9",
    panelBg: "#ffffff",
    ink: "#1e3330",
    inkMuted: "#53706b",
    accent: "#2d7c74",
    accentSoft: "#daf0ec",
    accentInk: "#ffffff",
    border: "#c4dfda",
    badgeBg: "#e2f2ef",
    badgeInk: "#215a54",
  },
};

export const CARD_THEME_LIST: CardThemeSpec[] = [
  CARD_THEMES.linen,
  CARD_THEMES.film,
  CARD_THEMES.craft,
  CARD_THEMES.night,
  CARD_THEMES.mint,
];

export interface CardFontSpec {
  id: CardFontId;
  label: string;
  cssFamily: string;
  canvasFamily: string;
}

export const CARD_FONTS: Record<CardFontId, CardFontSpec> = {
  rounded: {
    id: "rounded",
    label: "丸ゴシック（やさしい）",
    cssFamily:
      '"Hiragino Maru Gothic ProN", "Zen Maru Gothic", "Rounded Mplus 1c", ui-rounded, sans-serif',
    canvasFamily:
      '"Hiragino Maru Gothic ProN", "Rounded Mplus 1c", sans-serif',
  },
  serif: {
    id: "serif",
    label: "明朝体（エッセイ風）",
    cssFamily:
      '"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", Georgia, serif',
    canvasFamily: '"Hiragino Mincho ProN", "Yu Mincho", Georgia, serif',
  },
  sans: {
    id: "sans",
    label: "ゴシック（すっきり）",
    cssFamily:
      '"Hiragino Kaku Gothic ProN", "Noto Sans JP", system-ui, sans-serif',
    canvasFamily: '"Hiragino Kaku Gothic ProN", system-ui, sans-serif',
  },
  mono: {
    id: "mono",
    label: "等幅ミックス（旅ログ風）",
    cssFamily:
      '"SF Mono", ui-monospace, "Hiragino Kaku Gothic ProN", monospace',
    canvasFamily: '"SF Mono", ui-monospace, "Hiragino Kaku Gothic ProN", monospace',
  },
};

export const CARD_FONT_LIST: CardFontSpec[] = [
  CARD_FONTS.rounded,
  CARD_FONTS.serif,
  CARD_FONTS.sans,
  CARD_FONTS.mono,
];

export const MOOD_COPY_SUGGESTIONS: string[] = [
  "予定よりすこし寄り道して、ちょうどいい速度になった二日間。",
  "点と点のあいだの海風がいちばん記憶に残った。",
  "地図どおりじゃなくていい。余白のある旅がいちばん贅沢。",
  "帰り道に思い出すのは、大きな名所より角の珈琲と夕焼け。",
  "レンタカーと自転車を乗り継いで、風の匂いが変わる距離を測った。",
];
