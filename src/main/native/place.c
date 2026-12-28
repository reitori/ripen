// What Ripen needs from macOS to be a good desktop, and Electron doesn't offer.
//
//   place(handle, level, behavior) -> [level, behavior] as macOS has them now
//     Places a window among the others. Electron can do nearly all of it, but it
//     also marks the window as an ordinary one (NSWindowCollectionBehaviorManaged),
//     which macOS says must not be combined with staying put like the desktop.
//   look() -> [keys, own, front, path, app, path, app, path, ...]
//     Who is on the main screen, on the desktop that is in front now: how many
//     large windows Ripen has there (0 or more), the active app, and the other apps
//     with a window there, the top one first. Apps are process ids. `keys` is how
//     many milliseconds ago some key was pressed or let go. Only that is asked for,
//     never which key, a title or a picture, so macOS needs no permission.
//   give(app) -> true if macOS was asked
//     Makes another app the active one, without bringing up all of its windows.
//
// Written without Apple's headers so it can be built on any system:
//   python3 -m pip install ziglang
//   python3 -m ziglang cc -target aarch64-macos.12.0 -shared -O2 -undefined dynamic_lookup -o place-arm64.node place.c
//   python3 -m ziglang cc -target x86_64-macos.12.0  -shared -O2 -undefined dynamic_lookup -o place-x64.node place.c
#include <dlfcn.h>
#include <stddef.h>
#include <stdint.h>

typedef void *napi_env, *napi_value, *napi_callback_info;
typedef napi_value (*napi_callback)(napi_env, napi_callback_info);
extern int napi_get_cb_info(napi_env, napi_callback_info, size_t *, napi_value *, napi_value *, void **);
extern int napi_get_buffer_info(napi_env, napi_value, void **, size_t *);
extern int napi_get_value_int64(napi_env, napi_value, int64_t *);
extern int napi_create_int64(napi_env, int64_t, napi_value *);
extern int napi_create_array(napi_env, napi_value *);
extern int napi_set_element(napi_env, napi_value, uint32_t, napi_value);
extern int napi_throw_error(napi_env, const char *, const char *);
extern int napi_create_string_utf8(napi_env, const char *, size_t, napi_value *);
extern int napi_get_boolean(napi_env, int, napi_value *);
extern int napi_set_named_property(napi_env, napi_value, const char *, napi_value);
extern int napi_create_function(napi_env, const char *, size_t, napi_callback, void *, napi_value *);

typedef void *id, *SEL;
static SEL (*sel)(const char *);
static void *msg; // objc_msgSend, called with the exact type of each method

static id (*class_named)(const char *);

static napi_value fail(napi_env env, const char *why) { napi_throw_error(env, NULL, why); return NULL; }
static int ready(void) {
  if (msg) return 1;
  void *objc = dlopen("/usr/lib/libobjc.A.dylib", RTLD_LAZY);
  if (!objc) return 0;
  sel = (SEL (*)(const char *))dlsym(objc, "sel_registerName");
  class_named = (id (*)(const char *))dlsym(objc, "objc_getClass");
  void *send = dlsym(objc, "objc_msgSend");
  if (sel && class_named) msg = send;
  return msg != NULL;
}
static id get(id from, const char *what) { return from ? ((id (*)(id, SEL))msg)(from, sel(what)) : NULL; }
static int can(id it, const char *what) { return it && ((signed char (*)(id, SEL, SEL))msg)(it, sel("respondsToSelector:"), sel(what)); }

static napi_value place(napi_env env, napi_callback_info info) {
  napi_value arg[3], out, v;
  size_t n = 3, size = 0;
  void *data = NULL;
  int64_t level, behavior;
  if (napi_get_cb_info(env, info, &n, arg, NULL, NULL) || n < 3 || napi_get_buffer_info(env, arg[0], &data, &size) || size < sizeof(id)
      || napi_get_value_int64(env, arg[1], &level) || napi_get_value_int64(env, arg[2], &behavior)) return fail(env, "place needs a window handle and two numbers");
  if (!ready()) return fail(env, "no Objective-C here");
  id window = get(*(id *)data, "window");
  if (!window) return fail(env, "the window is gone");
  ((void (*)(id, SEL, unsigned long))msg)(window, sel("setCollectionBehavior:"), (unsigned long)behavior);
  ((void (*)(id, SEL, long))msg)(window, sel("setLevel:"), (long)level);
  napi_create_array(env, &out);
  napi_create_int64(env, ((long (*)(id, SEL))msg)(window, sel("level")), &v); napi_set_element(env, out, 0, v);
  napi_create_int64(env, (int64_t)((unsigned long (*)(id, SEL))msg)(window, sel("collectionBehavior")), &v); napi_set_element(env, out, 1, v);
  return out;
}

// ---- The windows of the desktop in front ----
typedef struct { double x, y, width, height; } Rect;
enum { ON_SCREEN = 1, NO_DESKTOP = 16, DOUBLE = 13, KEY_DOWN = 10, MODIFIER = 12, MOST = 64 };
static struct {
  const void *(*windows)(uint32_t, uint32_t);
  signed char (*rect)(const void *, Rect *);
  Rect (*screen)(uint32_t);
  uint32_t (*main)(void);
  double (*since)(int32_t, uint32_t);
  long (*count)(const void *);
  const void *(*at)(const void *, long);
  const void *(*value)(const void *, const void *);
  signed char (*number)(const void *, long, void *);
  void (*release)(const void *);
  const void **pid, **layer, **alpha, **bounds;
} cg;
static int sees(void) {
  static int asked, yes;
  if (asked) return yes;
  asked = 1;
  void *g = dlopen("/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics", RTLD_LAZY);
  void *f = dlopen("/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation", RTLD_LAZY);
  if (!g || !f) return 0;
  *(void **)&cg.windows = dlsym(g, "CGWindowListCopyWindowInfo");
  *(void **)&cg.rect = dlsym(g, "CGRectMakeWithDictionaryRepresentation");
  *(void **)&cg.screen = dlsym(g, "CGDisplayBounds");
  *(void **)&cg.main = dlsym(g, "CGMainDisplayID");
  *(void **)&cg.since = dlsym(g, "CGEventSourceSecondsSinceLastEventType");
  cg.pid = dlsym(g, "kCGWindowOwnerPID");
  cg.layer = dlsym(g, "kCGWindowLayer");
  cg.alpha = dlsym(g, "kCGWindowAlpha");
  cg.bounds = dlsym(g, "kCGWindowBounds");
  *(void **)&cg.count = dlsym(f, "CFArrayGetCount");
  *(void **)&cg.at = dlsym(f, "CFArrayGetValueAtIndex");
  *(void **)&cg.value = dlsym(f, "CFDictionaryGetValue");
  *(void **)&cg.number = dlsym(f, "CFNumberGetValue");
  *(void **)&cg.release = dlsym(f, "CFRelease");
  return yes = cg.windows && cg.rect && cg.screen && cg.main && cg.since && cg.pid && cg.layer && cg.alpha && cg.bounds && cg.count && cg.at && cg.value && cg.number && cg.release;
}
static double number(const void *window, const void *key, double otherwise) {
  const void *v = cg.value(window, key);
  double d;
  return v && cg.number(v, DOUBLE, &d) ? d : otherwise;
}
static id app_with(int pid) { return ((id (*)(id, SEL, int))msg)(class_named("NSRunningApplication"), sel("runningApplicationWithProcessIdentifier:"), pid); }
static int pid_of(id app) { return app ? ((int (*)(id, SEL))msg)(app, sel("processIdentifier")) : 0; }
static void add_app(napi_env env, napi_value out, uint32_t *n, int pid, id app) {
  napi_value v;
  id path = get(get(app, "bundleURL"), "path");
  const char *text = path ? ((const char *(*)(id, SEL))msg)(path, sel("UTF8String")) : NULL;
  napi_create_int64(env, pid, &v); napi_set_element(env, out, (*n)++, v);
  napi_create_string_utf8(env, text ? text : "", (size_t)-1, &v); napi_set_element(env, out, (*n)++, v);
}

static napi_value look(napi_env env, napi_callback_info info) {
  napi_value out, v;
  int pids[MOST], found = 0, own = 0;
  uint32_t n = 0;
  (void)info;
  if (!ready() || !sees()) return fail(env, "no window list here");
  const int me = pid_of(get(class_named("NSRunningApplication"), "currentApplication"));
  const Rect screen = cg.screen(cg.main());
  const void *list = cg.windows(ON_SCREEN | NO_DESKTOP, 0);
  if (!list) return fail(env, "macOS gave no window list");
  for (long i = 0, all = cg.count(list); i < all; i++) {
    const void *w = cg.at(list, i), *where = w ? cg.value(w, *cg.bounds) : NULL;
    Rect r;
    const int pid = w ? (int)number(w, *cg.pid, 0) : 0;
    if (!pid || !where || !cg.rect(where, &r)) continue;
    const double wide = (r.x + r.width < screen.x + screen.width ? r.x + r.width : screen.x + screen.width) - (r.x > screen.x ? r.x : screen.x);
    const double high = (r.y + r.height < screen.y + screen.height ? r.y + r.height : screen.y + screen.height) - (r.y > screen.y ? r.y : screen.y);
    // Some apps keep tiny or clear windows around that nobody sees.
    if (wide < 60 || high < 60 || number(w, *cg.alpha, 1) < 0.05) continue;
    if (pid == me) { own += wide > 300 && high > 300; continue; } // not the floating timer
    if (number(w, *cg.layer, 1) != 0) continue; // the menu bar, the Dock, and what floats above everything
    int known = found == MOST;
    for (int k = 0; k < found; k++) known |= pids[k] == pid;
    if (!known) pids[found++] = pid;
  }
  cg.release(list);
  const double down = cg.since(0, KEY_DOWN), modifier = cg.since(0, MODIFIER), keys = down < modifier ? down : modifier;
  napi_create_array(env, &out);
  napi_create_int64(env, (int64_t)((keys < 1e6 ? keys : 1e6) * 1000), &v); napi_set_element(env, out, n++, v);
  napi_create_int64(env, own, &v); napi_set_element(env, out, n++, v);
  id front = get(get(class_named("NSWorkspace"), "sharedWorkspace"), "frontmostApplication");
  add_app(env, out, &n, pid_of(front), front);
  for (int k = 0; k < found; k++) add_app(env, out, &n, pids[k], app_with(pids[k]));
  return out;
}

static napi_value give(napi_env env, napi_callback_info info) {
  napi_value arg[1], out;
  size_t n = 1;
  int64_t pid;
  if (napi_get_cb_info(env, info, &n, arg, NULL, NULL) || n < 1 || napi_get_value_int64(env, arg[0], &pid)) return fail(env, "give needs an app");
  if (!ready()) return fail(env, "no Objective-C here");
  id to = app_with((int)pid), us = get(class_named("NSApplication"), "sharedApplication");
  int asked = 0;
  if (to && can(us, "yieldActivationToApplication:") && can(to, "activateFromApplication:options:")) { // macOS 14: the active app says who is next
    ((void (*)(id, SEL, id))msg)(us, sel("yieldActivationToApplication:"), to);
    asked = ((signed char (*)(id, SEL, id, unsigned long))msg)(to, sel("activateFromApplication:options:"), get(class_named("NSRunningApplication"), "currentApplication"), 0);
  }
  if (to && !asked) asked = ((signed char (*)(id, SEL, unsigned long))msg)(to, sel("activateWithOptions:"), 2);
  napi_get_boolean(env, asked != 0, &out);
  return out;
}

__attribute__((visibility("default"))) napi_value napi_register_module_v1(napi_env env, napi_value exports) {
  const struct { const char *name; napi_callback run; } all[] = { { "place", place }, { "look", look }, { "give", give } };
  for (int i = 0; i < 3; i++) {
    napi_value fn;
    if (napi_create_function(env, all[i].name, (size_t)-1, all[i].run, NULL, &fn) || napi_set_named_property(env, exports, all[i].name, fn)) return NULL;
  }
  return exports;
}
