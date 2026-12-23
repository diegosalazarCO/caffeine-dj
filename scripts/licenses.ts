/**
 * The licences a demo song may have, and their official addresses. All of them let us cut a song, mix it and share the
 * result, as long as nobody makes money with it. One that forbids changes (ND) can never be here: every mix is a change.
 */
export const LICENSES = {
  'CC0-1.0': 'https://creativecommons.org/publicdomain/zero/1.0/',
  'CC-BY-3.0': 'https://creativecommons.org/licenses/by/3.0/',
  'CC-BY-4.0': 'https://creativecommons.org/licenses/by/4.0/',
  'CC-BY-SA-3.0': 'https://creativecommons.org/licenses/by-sa/3.0/',
  'CC-BY-SA-4.0': 'https://creativecommons.org/licenses/by-sa/4.0/',
  'CC-BY-NC-3.0': 'https://creativecommons.org/licenses/by-nc/3.0/',
  'CC-BY-NC-4.0': 'https://creativecommons.org/licenses/by-nc/4.0/',
  'CC-BY-NC-SA-3.0': 'https://creativecommons.org/licenses/by-nc-sa/3.0/',
  'CC-BY-NC-SA-3.0-US': 'https://creativecommons.org/licenses/by-nc-sa/3.0/us/',
  'CC-BY-NC-SA-4.0': 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
} as const;

export type License = keyof typeof LICENSES;
