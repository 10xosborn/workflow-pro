import 'i18next';

import type { defaultNS, resources } from './index';

// Makes t() accept only keys that en-GB.json has. Keys are whole strings with dots in them, as at
// run time (keySeparator false), and plural forms are found by their key without the suffix.
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: typeof defaultNS;
    resources: (typeof resources)['en-GB'];
    keySeparator: false;
  }
}
