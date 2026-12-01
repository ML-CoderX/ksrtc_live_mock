import { createContext, useContext } from 'react';
import * as catalog from '../../shared/i18n.js';

export const LanguageContext = createContext('en');
export const preferenceKey = 'karavali.language';
export function readLanguage() {
  try {
    return localStorage.getItem(preferenceKey) === 'kn' ? 'kn' : 'en';
  } catch {
    return 'en';
  }
}

const locales = Object.fromEntries(
  ['en', 'kn'].map((language) => [
    language,
    {
      language,
      t: (key, values) => catalog.t(key, values, language),
      stopName: (name) => catalog.stopName(name, language),
      incidentReason: (reason) => catalog.incidentReason(reason, language),
      passengerTime: (value, includePeriod) =>
        catalog.passengerTime(value, includePeriod, language),
      passengerTimeRange: (start, end) =>
        catalog.passengerTimeRange(start, end, language),
    },
  ]),
);
export function useI18n() {
  return locales[useContext(LanguageContext)];
}
