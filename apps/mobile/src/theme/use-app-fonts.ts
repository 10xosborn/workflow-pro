// On Android and iOS the fonts are embedded at build time (app.config.ts), so there's nothing to load.
export function useAppFonts(): [loaded: boolean, error: Error | null] {
  return [true, null];
}
