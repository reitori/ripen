// What Ripen needs from Windows, and Electron doesn't offer. place.c is the same for macOS.
//
//   front() -> [window, path] of the window in front, or null
//   windows() -> [window, path, window, path, ...], every window that a person can see, the top one first
//     Only the program file of a window is asked for, never what is in it.
//   raise(handle) -> true if the window with this handle (from Electron) is in front at once. It can also take a moment.
//   give(window) -> the same for a window of another app
//   title(window) -> its title
//   address(window) -> [text, focused] of the address field of a browser, or null if there is none.
//     Asked in the way of screen readers (Active Accessibility). It looks at the browser's own bars, not into the page.
//   shut(window) -> true if the button that closes the open tab was found and pressed. The window can stay behind others.
//   shutByKeys(window) -> true if the window came to the front and was sent Ctrl+W
//
// front, windows, raise and give are quick and run in Ripen itself. The rest waits for another
// app, so it runs in a process of its own (pc-look.js).
//
// It finds Node's functions in the running program, so it can be built on any system without its files:
//   python3 -m pip install ziglang
//   python3 -m ziglang cc -target x86_64-windows-gnu -shared -O2 -s -o pc-x64.node pc.c -lole32 -loleaut32 -loleacc -luuid -ldwmapi
#define COBJMACROS
#define UNICODE
#include <windows.h>
#include <dwmapi.h>
#include <oleacc.h>
#include <stdint.h>
#include <wchar.h>

typedef void *napi_env, *napi_value, *napi_callback_info;
typedef napi_value (*napi_callback)(napi_env, napi_callback_info);
static struct {
  int (*args)(napi_env, napi_callback_info, size_t *, napi_value *, napi_value *, void **);
  int (*bytes)(napi_env, napi_value, void **, size_t *);
  int (*number)(napi_env, napi_value, int64_t *);
  int (*new_number)(napi_env, int64_t, napi_value *);
  int (*new_text)(napi_env, const wchar_t *, size_t, napi_value *);
  int (*new_list)(napi_env, napi_value *);
  int (*put)(napi_env, napi_value, uint32_t, napi_value);
  int (*yes_no)(napi_env, int, napi_value *);
  int (*null)(napi_env, napi_value *);
  int (*name)(napi_env, napi_value, const char *, napi_value);
  int (*function)(napi_env, const char *, size_t, napi_callback, void *, napi_value *);
} js;
static int ready(void) {
  const HMODULE node = GetModuleHandleW(NULL);
  const struct { void *at; const char *name; } all[] = {
    { &js.args, "napi_get_cb_info" }, { &js.bytes, "napi_get_buffer_info" }, { &js.number, "napi_get_value_int64" }, { &js.new_number, "napi_create_int64" },
    { &js.new_text, "napi_create_string_utf16" }, { &js.new_list, "napi_create_array" }, { &js.put, "napi_set_element" }, { &js.yes_no, "napi_get_boolean" },
    { &js.null, "napi_get_null" }, { &js.name, "napi_set_named_property" }, { &js.function, "napi_create_function" },
  };
  for (size_t i = 0; i < sizeof all / sizeof *all; i++) if (!(*(FARPROC *)all[i].at = GetProcAddress(node, all[i].name))) return 0;
  return 1;
}
static napi_value null(napi_env env) { napi_value v; js.null(env, &v); return v; }
static napi_value yes(napi_env env, int is) { napi_value v; js.yes_no(env, is != 0, &v); return v; }
static HWND window_of(napi_env env, napi_callback_info info) {
  napi_value arg[1]; size_t n = 1; int64_t w = 0;
  if (js.args(env, info, &n, arg, NULL, NULL) || n < 1 || js.number(env, arg[0], &w)) return NULL;
  return IsWindow((HWND)(intptr_t)w) ? (HWND)(intptr_t)w : NULL;
}

// ---- Windows and their programs ----
static int path_of(HWND w, wchar_t *path, DWORD size) {
  DWORD pid = 0;
  GetWindowThreadProcessId(w, &pid);
  const HANDLE p = pid ? OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid) : NULL;
  const int ok = p && QueryFullProcessImageNameW(p, 0, path, &size);
  if (p) CloseHandle(p);
  return ok;
}
typedef struct { HWND frame, found; } Inner;
static BOOL CALLBACK inner(HWND w, LPARAM to) {
  Inner *it = (Inner *)to; DWORD a, b;
  GetWindowThreadProcessId(w, &a); GetWindowThreadProcessId(it->frame, &b);
  if (a == b) return TRUE;
  it->found = w;
  return FALSE;
}
/** An app from the Microsoft Store can sit in a frame that belongs to Windows. Then the app is the one inside. */
static int app_of(HWND w, wchar_t *path, DWORD size) {
  if (!path_of(w, path, size)) return 0;
  const wchar_t *name = wcsrchr(path, L'\\');
  if (!name || _wcsicmp(name + 1, L"ApplicationFrameHost.exe")) return 1;
  Inner it = { w, NULL };
  EnumChildWindows(w, inner, (LPARAM)&it);
  return !it.found || path_of(it.found, path, size);
}
static void add(napi_env env, napi_value list, uint32_t *n, HWND w, const wchar_t *path) {
  napi_value v;
  js.new_number(env, (int64_t)(intptr_t)w, &v); js.put(env, list, (*n)++, v);
  js.new_text(env, path, wcslen(path), &v); js.put(env, list, (*n)++, v);
}
static napi_value front(napi_env env, napi_callback_info info) {
  wchar_t path[2048]; napi_value out; uint32_t n = 0;
  const HWND w = GetForegroundWindow();
  (void)info;
  if (!w || !app_of(w, path, 2048)) return null(env);
  js.new_list(env, &out); add(env, out, &n, w, path);
  return out;
}
typedef struct { napi_env env; napi_value list; uint32_t n; } Listing;
static BOOL CALLBACK seen(HWND w, LPARAM to) {
  Listing *it = (Listing *)to; wchar_t path[2048]; DWORD cloaked = 0;
  if (!IsWindowVisible(w) || GetWindow(w, GW_OWNER) || !GetWindowTextLengthW(w) || (GetWindowLongW(w, GWL_EXSTYLE) & WS_EX_TOOLWINDOW)) return TRUE;
  if (!DwmGetWindowAttribute(w, DWMWA_CLOAKED, &cloaked, sizeof cloaked) && cloaked) return TRUE; // on another desktop, or asleep
  if (app_of(w, path, 2048)) add(it->env, it->list, &it->n, w, path);
  return TRUE;
}
static napi_value windows(napi_env env, napi_callback_info info) {
  Listing it = { env, NULL, 0 };
  (void)info;
  js.new_list(env, &it.list);
  EnumWindows(seen, (LPARAM)&it);
  return it.list;
}
/** Windows lets only the app that was used last put a window in front. An empty move of the mouse makes that this one. */
static int to_front(HWND w) {
  if (IsIconic(w)) ShowWindow(w, SW_RESTORE);
  if (GetForegroundWindow() == w) return 1;
  INPUT nothing = { .type = INPUT_MOUSE };
  SendInput(1, &nothing, sizeof nothing);
  SetForegroundWindow(w);
  return GetForegroundWindow() == w;
}
static napi_value raise_own(napi_env env, napi_callback_info info) {
  napi_value arg[1]; size_t n = 1, size = 0; void *handle = NULL;
  if (js.args(env, info, &n, arg, NULL, NULL) || n < 1 || js.bytes(env, arg[0], &handle, &size) || size < sizeof(HWND)) return null(env);
  return yes(env, to_front(*(HWND *)handle));
}
static napi_value give(napi_env env, napi_callback_info info) { const HWND w = window_of(env, info); return yes(env, w && to_front(w)); }
static napi_value title(napi_env env, napi_callback_info info) {
  wchar_t text[2048]; napi_value out;
  const HWND w = window_of(env, info);
  if (!w) return null(env);
  js.new_text(env, text, (size_t)GetWindowTextW(w, text, 2048), &out);
  return out;
}

// ---- Inside a browser's window, without the page ----
// A part of it as screen readers see it: an object, or a child of one that is known by a number only.
typedef struct { IAccessible *of; VARIANT self; } Part;
static void let_go(Part *p) { if (p->of) IAccessible_Release(p->of); p->of = NULL; }
static long asked(const Part *p, int state) { // its role, or its state
  VARIANT v; VariantInit(&v);
  const HRESULT got = state ? IAccessible_get_accState(p->of, p->self, &v) : IAccessible_get_accRole(p->of, p->self, &v);
  const long is = SUCCEEDED(got) && v.vt == VT_I4 ? v.lVal : 0;
  VariantClear(&v);
  return is;
}
enum { FIELD = ROLE_SYSTEM_TEXT, TAB = ROLE_SYSTEM_PAGETAB, BUTTON = ROLE_SYSTEM_PUSHBUTTON };
static int left; // how many parts to look at before giving up
/** The first part with this role that can be seen, and for a tab the one that is open. It never looks into the page. */
static int search(const Part *in, long role, int depth, Part *found) {
  VARIANT parts[80]; long n = 0;
  if (depth > 30 || in->self.lVal != CHILDID_SELF || FAILED(AccessibleChildren(in->of, 0, 80, parts, &n))) return 0;
  int done = 0;
  for (long i = 0; i < n; i++) {
    Part at = { NULL, { .vt = VT_I4, .lVal = CHILDID_SELF } };
    IDispatch *child = NULL;
    if (parts[i].vt == VT_DISPATCH) child = parts[i].pdispVal;
    else if (parts[i].vt == VT_I4 && !done && IAccessible_get_accChild(in->of, parts[i], &child) != S_OK) child = NULL;
    if (done || left-- <= 0) { if (child) IDispatch_Release(child); continue; } // the rest only has to be let go of
    if (child) { IDispatch_QueryInterface(child, &IID_IAccessible, (void **)&at.of); IDispatch_Release(child); }
    else if (parts[i].vt == VT_I4) { at.of = in->of; IAccessible_AddRef(at.of); at.self = parts[i]; }
    if (!at.of) continue;
    const long is = asked(&at, 0);
    if (is == role) {
      const long state = asked(&at, 1);
      if (!(state & STATE_SYSTEM_INVISIBLE) && (role != TAB || (state & STATE_SYSTEM_SELECTED))) { *found = at; done = 1; continue; }
    }
    if (is != ROLE_SYSTEM_DOCUMENT && search(&at, role, depth + 1, found)) done = 1;
    let_go(&at);
  }
  return done;
}
static int find(HWND w, long role, Part *found) {
  Part all = { NULL, { .vt = VT_I4, .lVal = CHILDID_SELF } };
  CoInitializeEx(NULL, COINIT_MULTITHREADED); // if somebody has done this before, that will do as well
  if (!w || FAILED(AccessibleObjectFromWindow(w, (DWORD)OBJID_CLIENT, &IID_IAccessible, (void **)&all.of)) || !all.of) return 0;
  left = 1500;
  const int got = search(&all, role, 0, found);
  let_go(&all);
  return got;
}
static HWND field_in; static Part field; // looking for it takes a moment, asking it again doesn't
static napi_value address(napi_env env, napi_callback_info info) {
  const HWND w = window_of(env, info); napi_value out = NULL, v;
  if (!w) return null(env);
  for (int again = 0; again < 2 && !out; again++) {
    if (field.of && (again || field_in != w || asked(&field, 0) != FIELD)) let_go(&field);
    if (!field.of) { if (!find(w, FIELD, &field)) break; field_in = w; }
    BSTR text = NULL;
    if (SUCCEEDED(IAccessible_get_accValue(field.of, field.self, &text))) {
      js.new_list(env, &out);
      js.new_text(env, text ? text : L"", text ? SysStringLen(text) : 0, &v); js.put(env, out, 0, v);
      js.put(env, out, 1, yes(env, asked(&field, 1) & STATE_SYSTEM_FOCUSED));
    }
    SysFreeString(text);
  }
  return out ? out : null(env);
}
static napi_value shut(napi_env env, napi_callback_info info) {
  Part tab = { 0 }, button = { 0 }; int done = 0;
  if (find(window_of(env, info), TAB, &tab)) {
    left = 60;
    if (search(&tab, BUTTON, 0, &button)) done = SUCCEEDED(IAccessible_accDoDefaultAction(button.of, button.self));
  }
  let_go(&button); let_go(&tab);
  return yes(env, done);
}
static napi_value shut_by_keys(napi_env env, napi_callback_info info) {
  const HWND w = window_of(env, info);
  if (!w) return yes(env, 0);
  to_front(w);
  for (int i = 0; i < 20 && GetForegroundWindow() != w; i++) Sleep(20); // it can take a moment
  if (GetForegroundWindow() != w) return yes(env, 0); // never press keys in another app
  INPUT keys[4] = { 0 }; const WORD which[] = { VK_CONTROL, 'W', 'W', VK_CONTROL };
  for (int i = 0; i < 4; i++) { keys[i].type = INPUT_KEYBOARD; keys[i].ki.wVk = which[i]; keys[i].ki.dwFlags = i > 1 ? KEYEVENTF_KEYUP : 0; }
  return yes(env, SendInput(4, keys, sizeof *keys) == 4);
}

__declspec(dllexport) napi_value napi_register_module_v1(napi_env env, napi_value exports) {
  const struct { const char *name; napi_callback run; } all[] = { { "front", front }, { "windows", windows }, { "raise", raise_own }, { "give", give }, { "title", title }, { "address", address }, { "shut", shut }, { "shutByKeys", shut_by_keys } };
  if (!ready()) return NULL;
  for (size_t i = 0; i < sizeof all / sizeof *all; i++) {
    napi_value fn;
    if (js.function(env, all[i].name, (size_t)-1, all[i].run, NULL, &fn) || js.name(env, exports, all[i].name, fn)) return NULL;
  }
  return exports;
}
