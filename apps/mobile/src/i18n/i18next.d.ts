import 'i18next';

import type { defaultNS, resources } from './index';

// Makes t() accept only keys that en-GB.json has.
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: typeof defaultNS;
    resources: (typeof resources)['en-GB'];
  }
}
