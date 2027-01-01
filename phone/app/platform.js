// iOS needs a Home Screen app for notifications and can use a Clock shortcut.
// On Android the browser can connect first and install the app afterwards.
export const ios = /iPhone|iPod|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const android = /Android/i.test(navigator.userAgent);
export const installed = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
