// Connecting the iPhone (see iphone.js).
import { shell } from 'electron';
import { showCode } from '../../shared/phone-link.js';
import { my } from '../core.js';
import { KEY_PAGE, SIGN_UP } from '../online.js';

export const iphone = {
  /** Cloudflare in the browser: where a free account is made, or a key for Ripen with everything filled in. */
  openCloudflare: (what) => shell.openExternal(what === 'key' ? KEY_PAGE : SIGN_UP),
  /** Put the phone app online with the person's key. Gives 'taken' if it is there already and only opens with its code. */
  async setUpPhone({ key, code = null, anew = false }) {
    try { await my.phone.setUp(key, { code, anew }); return 'done'; } catch (e) { if (e.why === 'taken' && !code) return 'taken'; throw e; }
  },
  /** The link for the phone, which ends with the code. Only the sheet that shows them asks for it. */
  phoneLink() { const code = my.phone.code(); return code ? { link: `${my.phone.state().url}/#${code}`, code: showCode(code) } : null; },
  syncPhone: () => my.phone.sync(),
  disconnectPhone: () => my.phone.disconnect(),
};
