// Places a window among the others on a Mac. Electron can do nearly all of it,
// but it also marks the window as an ordinary one (NSWindowCollectionBehaviorManaged),
// which macOS says must not be combined with staying put like the desktop.
//
//   place(handle, level, behavior) -> [level, behavior] as macOS has them now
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
extern int napi_create_function(napi_env, const char *, size_t, napi_callback, void *, napi_value *);

typedef void *id, *SEL;
static SEL (*sel)(const char *);
static void *msg; // objc_msgSend, called with the exact type of each method

static napi_value fail(napi_env env, const char *why) { napi_throw_error(env, NULL, why); return NULL; }

static napi_value place(napi_env env, napi_callback_info info) {
  napi_value arg[3], out, v;
  size_t n = 3, size = 0;
  void *data = NULL;
  int64_t level, behavior;
  if (napi_get_cb_info(env, info, &n, arg, NULL, NULL) || n < 3 || napi_get_buffer_info(env, arg[0], &data, &size) || size < sizeof(id)
      || napi_get_value_int64(env, arg[1], &level) || napi_get_value_int64(env, arg[2], &behavior)) return fail(env, "place needs a window handle and two numbers");
  if (!msg) {
    void *objc = dlopen("/usr/lib/libobjc.A.dylib", RTLD_LAZY);
    if (!objc) return fail(env, "no Objective-C here");
    sel = (SEL (*)(const char *))dlsym(objc, "sel_registerName");
    msg = dlsym(objc, "objc_msgSend");
    if (!sel || !msg) return fail(env, "no Objective-C here");
  }
  id view = *(id *)data;
  id window = view ? ((id (*)(id, SEL))msg)(view, sel("window")) : NULL;
  if (!window) return fail(env, "the window is gone");
  ((void (*)(id, SEL, unsigned long))msg)(window, sel("setCollectionBehavior:"), (unsigned long)behavior);
  ((void (*)(id, SEL, long))msg)(window, sel("setLevel:"), (long)level);
  napi_create_array(env, &out);
  napi_create_int64(env, ((long (*)(id, SEL))msg)(window, sel("level")), &v); napi_set_element(env, out, 0, v);
  napi_create_int64(env, (int64_t)((unsigned long (*)(id, SEL))msg)(window, sel("collectionBehavior")), &v); napi_set_element(env, out, 1, v);
  return out;
}

__attribute__((visibility("default"))) napi_value napi_register_module_v1(napi_env env, napi_value exports) {
  napi_value fn;
  (void)exports;
  return napi_create_function(env, "place", 5, place, NULL, &fn) ? NULL : fn;
}
