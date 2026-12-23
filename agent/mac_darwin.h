#ifndef FOCUSGATE_MAC_H
#define FOCUSGATE_MAC_H
#include <stdint.h>
// Qaytarilgan char* larni Go tomoni free() qiladi.
char *fgFront(int32_t *pid);                 // "bundleID\tyo'l" — faol ilova
char *fgWindowTitle(int32_t pid);            // faol oyna sarlavhasi (Accessibility ruxsati kerak)
char *fgRunning(void);                       // har qatorda: pid\tbundleID\tyo'l
char *fgAppInfo(const char *path);           // bundleID\tnom\tkategoriya\tfonIlova(0/1)
char *fgIcon(const char *path);              // 32x32 PNG, base64
double fgIdle(void);
int fgTrusted(int prompt);
void fgCmdW(int32_t pid);
void fgQuit(int32_t pid);                    // "Quit" so'rovi: saqlanmagan ish bo'lsa ilova o'zi so'raydi
void fgHide(int32_t pid);
void fgUnhide(int32_t pid);
int fgOnConsole(void);
void fgOpen(const char *url);
void fgNotify(const char *title, const char *body);
void fgSetup(void);                          // App Nap o'chadi, ilova qayta bosilganda panel ochiladi
// Dastur oynasi (WKWebView)
void fgWindow(const char *url, const char *init, const char *offline);
void fgWinEval(const char *js);
int fgWinOpen(void);
char *fgBrowserURL(int32_t pid);             // faol brauzer tabining manzili (Accessibility)
#endif
