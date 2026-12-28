// Connecting the iPhone (see iphone.js).
import { shell } from 'electron';
import { my } from '../core.js';
import { KEY_PAGE, SIGN_UP } from '../online.js';

export const iphone = {
  /** Cloudflare in the browser: where a free account is made, or a key for Ripen with everything filled in. */
  openCloudflare: (what) => shell.openExternal(what === 'key' ? KEY_PAGE : SIGN_UP),
  /** Put the phone app online with the person's key. Gives 'taken' if it belongs to another Mac, and then takes it over with `anew`. */
  async setUpPhone({ key, anew = false }) {
    try { await my.phone.setUp(key, { anew }); return 'done'; } catch (e) { if (e.why === 'taken') return 'taken'; throw e; }
  },
  /** { link, code, until } to let one phone in, once. Null while the line is down. */
  invitePhone: () => my.phone.invite().catch(() => null),
  /** Gives whether the service knows already. */
  lockOutPhones: () => my.phone.lockOut(),
  syncPhone: () => my.phone.retry(),
  /** Gives false if the service could not be told. With `anyway` it is done regardless. */
  disconnectPhone: (anyway) => my.phone.disconnect(anyway === true),
};
