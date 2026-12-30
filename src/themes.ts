import {
  DARK_DEFAULTS,
  getResolvedPalette,
  LIGHT_DEFAULTS,
  resolveEffectiveTheme,
  SHARED_DARK_THEME_PRESETS,
  SHARED_LIGHT_THEME_PRESETS,
  type CoreThemeMode,
  type CustomThemes,
  type ThemePalette,
  type ThemePreset,
} from 'chem-core/themes';

export type ThemeMode = CoreThemeMode;
export type { CustomThemes, ThemePalette, ThemePreset };
export { DARK_DEFAULTS, getResolvedPalette, LIGHT_DEFAULTS, resolveEffectiveTheme };

export const DARK_THEME_PRESETS: ThemePreset[] = [
  { id: 'radicraft-indigo', nameEs: 'Radicraft Índigo', nameEn: 'Radicraft Indigo', palette: {} },
  ...SHARED_DARK_THEME_PRESETS,
];

export const LIGHT_THEME_PRESETS: ThemePreset[] = [
  { id: 'radicraft-light', nameEs: 'Radicraft Claro', nameEn: 'Radicraft Light', palette: {} },
  ...SHARED_LIGHT_THEME_PRESETS,
];
