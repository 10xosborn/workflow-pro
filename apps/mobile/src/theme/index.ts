import { colors, components, rounded, spacing, typography } from './tokens';

export const theme = { colors, components, rounded, spacing, typography };

export type Theme = typeof theme;

export function useTheme(): Theme {
  return theme;
}
