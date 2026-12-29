// What a browser on Windows shows, as a link and a title. No system code here.

/** The link in an address field. Browsers leave out "https://" and "www.", so this puts the first one back. Null when it is no link, such as a search that somebody types. */
export function linkOf(text) {
  const t = String(text ?? '').trim();
  if (!t) return null;
  if (/^([a-z][a-z0-9+.-]*:\/\/|about:|view-source:|data:)/i.test(t)) return t;
  return !/\s/.test(t) && /^([\w-]+\.)+[a-z\d-]{2,}(:\d+)?([/?#]|$)|^localhost(:\d+)?([/?#]|$)/iu.test(t) ? `https://${t}` : null;
}
const bare = (link) => String(link ?? '').replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '');
export const sameLink = (a, b) => !!a && !!b && bare(a) === bare(b);

const BROWSER = /\s[-–—]\s(Google Chrome|Chromium|Microsoft\u200b? ?Edge|Brave|Opera( GX)?|Comet|Dia|Mozilla Firefox|Firefox Developer Edition|Firefox Nightly|Zen Browser|LibreWolf|Waterfox|Floorp)( (Beta|Dev|Canary|Nightly))?(\s\((Incognito|InPrivate|Private)[^)]*\)|\s[-–—]\s[^-–—]{1,40})?$/u;
/** The title of the page from the title of the window: without the name of the browser, the profile and how many more tabs there are. */
export const titleOf = (text) => {
  const t = String(text ?? '').trim();
  const page = t.replace(BROWSER, '');
  if (page === t) return t;
  return page.replace(/\s[-–—]\s(Personal|Work|Profile \d+|Guest|InPrivate)$/u, '').replace(/ and \d+ more (pages?|tabs?)$/, '').replace(/^\(\d+\)\s+/, '').trim();
};
