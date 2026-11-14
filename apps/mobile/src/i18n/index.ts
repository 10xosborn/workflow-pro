import { getLocales } from 'expo-localization';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import enGB from './en-GB.json';

// Every string the app shows comes from here (CLAUDE.md). English (en-GB) is the only language
// for now; Twi comes later, and a phone set to it will then get it with no change to this file.
// Keys are whole strings with dots in them ("app.name"), not paths, so one search finds a key in
// the code and in the file.
export const defaultNS = 'translation';
export const resources = { 'en-GB': { translation: enGB } } as const;

const languages = Object.keys(resources);
const phoneLanguage = getLocales()
  .map((locale) => locale.languageTag)
  .find((tag) => languages.includes(tag));

// With the strings passed in, this finishes before the first screen renders.
void i18n.use(initReactI18next).init({
  resources,
  lng: phoneLanguage ?? 'en-GB',
  fallbackLng: 'en-GB',
  defaultNS,
  keySeparator: false,
  // React escapes what it renders.
  interpolation: { escapeValue: false },
});

export default i18n;
