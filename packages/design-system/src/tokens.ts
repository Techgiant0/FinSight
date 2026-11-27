import type { AccessibilityPreferences } from '@finsight/shared-types';

export interface ThemePalette {
  mode: 'light' | 'dark';
  highContrast: boolean;
  paper: string;
  ink: string;
  muted: string;
  line: string;
  brand: string;
  onBrand: string;
  soft: string;
  accent: string;
  onAccent: string;
  focusRing: string;
  balanceCardBg: string;
  balanceCardOverlay: string;
  balanceCardText: string;
  balanceCardSubtext: string;
  demoBadgeBg: string;
  demoBadgeText: string;
  errorBg: string;
  errorText: string;
  successBg: string;
  successText: string;
  warningBg: string;
  warningText: string;
  incomingBg: string;
  incomingText: string;
  outgoingBg: string;
  outgoingText: string;
}

/**
 * Approved "Human Rhythm" light theme tokens from Tidal Ledger.
 */
export const HUMAN_RHYTHM_LIGHT: ThemePalette = {
  mode: 'light',
  highContrast: false,
  paper: '#FBF7EF',
  ink: '#172C2C',
  muted: '#536565',
  line: '#D7DCD5',
  brand: '#073B3A',
  onBrand: '#FBF7EF',
  soft: '#E7EFEA',
  accent: '#F4B183',
  onAccent: '#172C2C',
  focusRing: '#D17A43',
  balanceCardBg: '#073B3A',
  balanceCardOverlay: 'rgba(7, 59, 58, 0.22)',
  balanceCardText: '#FBF7EF',
  balanceCardSubtext: '#D5EAE5',
  demoBadgeBg: '#F8D5B7',
  demoBadgeText: '#173B39',
  errorBg: '#FFE8E2',
  errorText: '#A63427',
  successBg: '#D9EBE3',
  successText: '#073B3A',
  warningBg: '#FFF0DC',
  warningText: '#7A4100',
  incomingBg: '#D9EBE3',
  incomingText: '#073B3A',
  outgoingBg: '#FAE0CD',
  outgoingText: '#593B25',
};

/**
 * Approved "Ocean Rhythm" dark theme tokens from Tidal Ledger.
 */
export const OCEAN_RHYTHM_DARK: ThemePalette = {
  mode: 'dark',
  highContrast: false,
  paper: '#121A1E',
  ink: '#F4F8F7',
  muted: '#B5C9C8',
  line: '#3D5155',
  brand: '#6CDED1',
  onBrand: '#121A1E',
  soft: '#223539',
  accent: '#6CDED1',
  onAccent: '#121A1E',
  focusRing: '#D17A43',
  balanceCardBg: '#073B3A',
  balanceCardOverlay: 'rgba(7, 59, 58, 0.22)',
  balanceCardText: '#F4F8F7',
  balanceCardSubtext: '#D5EAE5',
  demoBadgeBg: '#F8D5B7',
  demoBadgeText: '#173B39',
  errorBg: '#3D1A18',
  errorText: '#FF9A8D',
  successBg: '#193B36',
  successText: '#6CDED1',
  warningBg: '#3C2812',
  warningText: '#F4B183',
  incomingBg: '#193B36',
  incomingText: '#6CDED1',
  outgoingBg: '#3B281B',
  outgoingText: '#F4B183',
};

export function resolveThemePalette(params: {
  isDark: boolean;
  highContrast: boolean;
}): ThemePalette {
  const base = params.isDark ? OCEAN_RHYTHM_DARK : HUMAN_RHYTHM_LIGHT;
  if (!params.highContrast) return base;

  if (params.isDark) {
    return {
      ...base,
      highContrast: true,
      paper: '#06090B',
      ink: '#FFFFFF',
      muted: '#E0ECEB',
      line: '#9ADAD2',
      brand: '#7FF5E7',
      onBrand: '#06090B',
      soft: '#142327',
      focusRing: '#FFD166',
    };
  }

  return {
    ...base,
    highContrast: true,
    paper: '#FFFFFF',
    ink: '#081515',
    muted: '#233838',
    line: '#172C2C',
    brand: '#042928',
    onBrand: '#FFFFFF',
    soft: '#E1ECE6',
    focusRing: '#B54D0B',
  };
}

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
} as const;

export const RADII = {
  sm: 8,
  md: 10,
  lg: 12,
  xl: 14,
  pill: 999,
} as const;

export const TOUCH_TARGETS = {
  minControlHeight: 48,
  primaryButtonHeight: 55,
  keypadKeyHeight: 59,
  bankRowHeight: 66,
} as const;

export const TYPOGRAPHY = {
  uiRegular: 'DMSans_400Regular',
  uiMedium: 'DMSans_500Medium',
  uiSemiBold: 'DMSans_600SemiBold',
  uiBold: 'DMSans_700Bold',
  numericRegular: 'AtkinsonHyperlegible_400Regular',
  numericBold: 'AtkinsonHyperlegible_700Bold',
} as const;

export function getScaledFontSizes(prefs: Pick<AccessibilityPreferences, 'fontScale' | 'interactionMode'>) {
  const modeBoost = prefs.interactionMode === 'low_vision' ? 1.15 : 1.0;
  const scale = Math.min(1.5, Math.max(1.0, prefs.fontScale * modeBoost));
  return {
    scale,
    h1: Math.round(29 * scale),
    h2: Math.round(18 * scale),
    body: Math.round(16 * scale),
    sub: Math.round(15 * scale),
    label: Math.round(14 * scale),
    caption: Math.round(12 * scale),
    balanceAmount: Math.round(34 * scale),
    entryAmount: Math.round(38 * scale),
  };
}

