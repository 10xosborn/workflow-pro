// Generated from DESIGN.md's front matter by `npm run tokens`. Don't edit by hand.

export const colors = {
  blue: '#004E89',
  'blue-900': '#003760',
  'blue-100': '#D6E3EC',
  'blue-50': '#EBF1F6',
  orange: '#FF6B35',
  'orange-strong': '#E85A2A',
  'orange-base': '#B84D26',
  'on-orange': '#111111',
  green: '#1D9E75',
  'green-text': '#0F6E56',
  'green-50': '#E8F5F1',
  ink: '#111111',
  'ink-secondary': '#4A5868',
  white: '#FFFFFF',
  page: '#EEF2F5',
  block: '#FFFFFF',
  'block-base': '#B4C1CC',
  line: '#DCE1E6',
  red: '#B0173A',
  'red-base': '#6E0E24',
  'red-50': '#FBE9EC',
} as const;

export const typography = {
  figure: {
    fontFamily: 'Barlow',
    fontWeight: '700',
    fontSize: 40,
    lineHeight: 48,
    fontVariant: ['tabular-nums'],
  },
  'figure-row': {
    fontFamily: 'Barlow',
    fontWeight: '700',
    fontSize: 24,
    lineHeight: 32,
    fontVariant: ['tabular-nums'],
  },
  title: {
    fontFamily: 'Onest',
    fontWeight: '700',
    fontSize: 24,
    lineHeight: 32,
    letterSpacing: -0.24,
  },
  body: {
    fontFamily: 'Onest',
    fontWeight: '500',
    fontSize: 17,
    lineHeight: 24,
  },
  'body-strong': {
    fontFamily: 'Onest',
    fontWeight: '700',
    fontSize: 17,
    lineHeight: 24,
  },
  label: {
    fontFamily: 'Onest',
    fontWeight: '700',
    fontSize: 14,
    lineHeight: 20,
  },
  caption: {
    fontFamily: 'Onest',
    fontWeight: '500',
    fontSize: 14,
    lineHeight: 20,
  },
} as const;

export const rounded = {
  chip: 8,
  block: 12,
  'photo-in-block': 8,
  sheet: 24,
  full: 9999,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  '2xl': 32,
  '3xl': 48,
} as const;

export const components = {
  block: {
    backgroundColor: '#FFFFFF',
    baseColor: '#B4C1CC',
    baseHeight: 4,
    rounded: 12,
    padding: 16,
  },
  'button-primary': {
    backgroundColor: '#FF6B35',
    textColor: '#111111',
    baseColor: '#B84D26',
    rounded: 12,
    height: 56,
  },
  'button-secondary': {
    backgroundColor: '#FFFFFF',
    textColor: '#111111',
    borderColor: '#111111',
    baseColor: '#B4C1CC',
    rounded: 12,
    height: 56,
  },
  'button-destructive': {
    backgroundColor: '#B0173A',
    textColor: '#FFFFFF',
    baseColor: '#6E0E24',
    rounded: 12,
    height: 56,
  },
  'chip-filter': {
    backgroundColor: '#FFFFFF',
    textColor: '#111111',
    borderColor: '#B4C1CC',
    rounded: 8,
    height: 32,
  },
  'chip-filter-selected': {
    backgroundColor: '#FF6B35',
    textColor: '#111111',
    baseColor: '#B84D26',
    rounded: 8,
  },
  'status-in-review': {
    backgroundColor: '#EBF1F6',
    textColor: '#004E89',
    rounded: 8,
  },
  'status-paid': {
    backgroundColor: '#E8F5F1',
    textColor: '#0F6E56',
    rounded: 8,
  },
  'status-error': {
    backgroundColor: '#FBE9EC',
    textColor: '#B0173A',
    rounded: 8,
  },
  'status-neutral': {
    backgroundColor: '#EEF2F5',
    textColor: '#111111',
    rounded: 8,
  },
  input: {
    backgroundColor: '#FFFFFF',
    textColor: '#111111',
    borderColor: '#B4C1CC',
    rounded: 12,
    height: 56,
  },
  'input-focus': {
    borderColor: '#004E89',
  },
  'input-error': {
    borderColor: '#B0173A',
  },
  slab: {
    backgroundColor: '#004E89',
    textColor: '#FFFFFF',
    rounded: 24,
  },
  'tab-active': {
    textColor: '#FFFFFF',
    indicatorColor: '#FFFFFF',
  },
  money: {
    textColor: '#0F6E56',
  },
  'honest-bar-on': {
    backgroundColor: '#004E89',
  },
  'honest-bar-off': {
    backgroundColor: '#EBF1F6',
  },
  'banner-info': {
    backgroundColor: '#EBF1F6',
    textColor: '#111111',
    baseColor: '#D6E3EC',
  },
} as const;
