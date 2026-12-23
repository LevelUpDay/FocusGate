// macOS'ga xos chaqiruvlar (Cocoa, Accessibility, UserNotifications). Go tomoni: plat_darwin.go
#import <Cocoa/Cocoa.h>
#import <ApplicationServices/ApplicationServices.h>
#import <UserNotifications/UserNotifications.h>
#include "mac_darwin.h"

extern void goReopen(void);
extern void goNotifyFallback(char *title, char *body);

static char *cstr(NSString *s) { return strdup(s.UTF8String ?: ""); }
static NSString *S(const char *c) { return [NSString stringWithUTF8String:c] ?: @""; }

char *fgFront(int32_t *pid) {
  @autoreleasepool {
    // NSWorkspace qiymati faqat asosiy oqim sikli aylanganda yangilanadi, Accessibility esa doim hozirgi holatni beradi
    NSRunningApplication *a = nil;
    AXUIElementRef sys = AXUIElementCreateSystemWide();
    CFTypeRef app = NULL;
    pid_t p = 0;
    if (sys) {
      AXUIElementSetMessagingTimeout(sys, 0.5);
      if (AXUIElementCopyAttributeValue(sys, kAXFocusedApplicationAttribute, &app) == kAXErrorSuccess && app) {
        if (AXUIElementGetPid((AXUIElementRef)app, &p) == kAXErrorSuccess) a = [NSRunningApplication runningApplicationWithProcessIdentifier:p];
        CFRelease(app);
      }
      CFRelease(sys);
    }
    if (!a) a = NSWorkspace.sharedWorkspace.frontmostApplication;
    *pid = a ? a.processIdentifier : 0;
    return cstr([NSString stringWithFormat:@"%@\t%@", a.bundleIdentifier ?: @"", a.bundleURL.path ?: a.executableURL.path ?: @""]);
  }
}

char *fgWindowTitle(int32_t pid) {
  @autoreleasepool {
    NSString *out = @"";
    AXUIElementRef app = AXUIElementCreateApplication(pid);
    if (!app) return cstr(out);
    AXUIElementSetMessagingTimeout(app, 0.5); // qotib qolgan ilova bizni ham to'xtatib qo'ymasin
    CFTypeRef win = NULL, title = NULL;
    if (AXUIElementCopyAttributeValue(app, kAXFocusedWindowAttribute, &win) == kAXErrorSuccess && win) {
      if (AXUIElementCopyAttributeValue((AXUIElementRef)win, kAXTitleAttribute, &title) == kAXErrorSuccess && title) {
        if (CFGetTypeID(title) == CFStringGetTypeID()) out = [NSString stringWithString:(__bridge NSString *)title];
        CFRelease(title);
      }
      CFRelease(win);
    }
    CFRelease(app);
    return cstr(out);
  }
}

char *fgRunning(void) {
  @autoreleasepool {
    NSMutableString *s = [NSMutableString string];
    for (NSRunningApplication *a in NSWorkspace.sharedWorkspace.runningApplications) {
      if (a.processIdentifier <= 0 || a.activationPolicy == NSApplicationActivationPolicyProhibited) continue;
      [s appendFormat:@"%d\t%@\t%@\n", a.processIdentifier, a.bundleIdentifier ?: @"", a.bundleURL.path ?: a.executableURL.path ?: @""];
    }
    return cstr(s);
  }
}

char *fgAppInfo(const char *path) {
  @autoreleasepool {
    NSString *p = S(path);
    // NSBundle keshlaydi — yangilangan ilova eski ma'lumot bermasin deb plist to'g'ridan-to'g'ri o'qiladi
    NSDictionary *d = [NSDictionary dictionaryWithContentsOfFile:[p stringByAppendingPathComponent:@"Contents/Info.plist"]];
    if (![d[@"CFBundleIdentifier"] isKindOfClass:NSString.class]) return cstr(@"");
    NSString *name = [NSFileManager.defaultManager displayNameAtPath:p];
    if ([name.pathExtension isEqualToString:@"app"]) name = name.stringByDeletingPathExtension;
    NSString *cat = [d[@"LSApplicationCategoryType"] isKindOfClass:NSString.class] ? d[@"LSApplicationCategoryType"] : @"";
    BOOL bg = [[d[@"LSUIElement"] description] boolValue] || [[d[@"LSBackgroundOnly"] description] boolValue];
    return cstr([NSString stringWithFormat:@"%@\t%@\t%@\t%d", d[@"CFBundleIdentifier"], name ?: @"", cat, bg]);
  }
}

char *fgIcon(const char *path) {
  @autoreleasepool {
    NSImage *img = [NSWorkspace.sharedWorkspace iconForFile:S(path)];
    if (!img) return cstr(@"");
    NSBitmapImageRep *rep = [[NSBitmapImageRep alloc] initWithBitmapDataPlanes:NULL pixelsWide:32 pixelsHigh:32 bitsPerSample:8 samplesPerPixel:4
                                                                      hasAlpha:YES isPlanar:NO colorSpaceName:NSDeviceRGBColorSpace bytesPerRow:0 bitsPerPixel:0];
    [NSGraphicsContext saveGraphicsState];
    NSGraphicsContext.currentContext = [NSGraphicsContext graphicsContextWithBitmapImageRep:rep];
    NSGraphicsContext.currentContext.imageInterpolation = NSImageInterpolationHigh;
    [img drawInRect:NSMakeRect(0, 0, 32, 32) fromRect:NSZeroRect operation:NSCompositingOperationSourceOver fraction:1];
    [NSGraphicsContext restoreGraphicsState];
    NSData *png = [rep representationUsingType:NSBitmapImageFileTypePNG properties:@{}];
    return cstr([png base64EncodedStringWithOptions:0] ?: @"");
  }
}

double fgIdle(void) { return CGEventSourceSecondsSinceLastEventType(kCGEventSourceStateCombinedSessionState, kCGAnyInputEventType); }

int fgTrusted(int prompt) {
  @autoreleasepool {
    NSDictionary *o = @{(__bridge NSString *)kAXTrustedCheckOptionPrompt : @(prompt != 0)};
    return AXIsProcessTrustedWithOptions((__bridge CFDictionaryRef)o);
  }
}

static CFTypeRef axCopy(CFTypeRef el, CFStringRef attr) {
  CFTypeRef v = NULL;
  return AXUIElementCopyAttributeValue((AXUIElementRef)el, attr, &v) == kAXErrorSuccess ? v : NULL;
}

// ⌘W ga bog'langan menyu bandini (Close Tab) bosadi. Menyu tiliga ham, klaviatura tartibiga ham bog'liq emas.
static BOOL pressCmdW(int32_t pid) {
  BOOL done = NO;
  AXUIElementRef app = AXUIElementCreateApplication(pid);
  if (!app) return NO;
  AXUIElementSetMessagingTimeout(app, 0.5);
  CFTypeRef bar = axCopy(app, kAXMenuBarAttribute), tops = bar ? axCopy(bar, kAXChildrenAttribute) : NULL;
  CFIndex n = tops ? CFArrayGetCount((CFArrayRef)tops) : 0;
  for (CFIndex i = 0; i < n && !done; i++) {
    CFTypeRef menus = axCopy(CFArrayGetValueAtIndex((CFArrayRef)tops, i), kAXChildrenAttribute);
    CFTypeRef items = menus && CFArrayGetCount((CFArrayRef)menus) ? axCopy(CFArrayGetValueAtIndex((CFArrayRef)menus, 0), kAXChildrenAttribute) : NULL;
    CFIndex m = items ? CFArrayGetCount((CFArrayRef)items) : 0;
    for (CFIndex k = 0; k < m && !done; k++) {
      CFTypeRef it = CFArrayGetValueAtIndex((CFArrayRef)items, k);
      CFTypeRef ch = axCopy(it, kAXMenuItemCmdCharAttribute);
      if (ch && CFGetTypeID(ch) == CFStringGetTypeID() && CFStringCompare((CFStringRef)ch, CFSTR("W"), kCFCompareCaseInsensitive) == kCFCompareEqualTo) {
        int mods = -1; // 0 — faqat ⌘ (⇧⌘W butun oynani yopadi, unga tegilmaydi)
        CFTypeRef mv = axCopy(it, kAXMenuItemCmdModifiersAttribute);
        if (mv) { CFNumberGetValue((CFNumberRef)mv, kCFNumberIntType, &mods); CFRelease(mv); }
        if (mods == 0) done = AXUIElementPerformAction((AXUIElementRef)it, kAXPressAction) == kAXErrorSuccess;
      }
      if (ch) CFRelease(ch);
    }
    if (items) CFRelease(items);
    if (menus) CFRelease(menus);
  }
  if (tops) CFRelease(tops);
  if (bar) CFRelease(bar);
  CFRelease(app);
  return done;
}

void fgCmdW(int32_t pid) {
  if (pressCmdW(pid)) return;
  UniChar w = 'w'; // menyudan topilmasa — klavish; brauzer hozir oldinda turibdi
  for (int down = 1; down >= 0; down--) {
    CGEventRef e = CGEventCreateKeyboardEvent(NULL, 13, down);
    if (!e) return;
    CGEventKeyboardSetUnicodeString(e, 1, &w);
    CGEventSetFlags(e, kCGEventFlagMaskCommand);
    CGEventPost(kCGHIDEventTap, e);
    CFRelease(e);
  }
}

void fgQuit(int32_t pid) {
  @autoreleasepool { [[NSRunningApplication runningApplicationWithProcessIdentifier:pid] terminate]; }
}

void fgHide(int32_t pid) {
  @autoreleasepool { [[NSRunningApplication runningApplicationWithProcessIdentifier:pid] hide]; }
}

void fgUnhide(int32_t pid) {
  @autoreleasepool {
    NSRunningApplication *a = [NSRunningApplication runningApplicationWithProcessIdentifier:pid];
    [a unhide];
    [a activateWithOptions:NSApplicationActivateAllWindows];
  }
}

int fgOnConsole(void) {
  CFDictionaryRef d = CGSessionCopyCurrentDictionary();
  if (!d) return 0;
  CFBooleanRef v = CFDictionaryGetValue(d, kCGSessionOnConsoleKey);
  int on = v && CFBooleanGetValue(v);
  CFRelease(d);
  return on;
}

void fgOpen(const char *url) {
  @autoreleasepool {
    NSURL *u = [NSURL URLWithString:S(url)];
    if (u) [NSWorkspace.sharedWorkspace openURL:u];
  }
}

void fgNotify(const char *title, const char *body) {
  @autoreleasepool {
    NSString *t = S(title), *b = S(body);
    if (!NSBundle.mainBundle.bundleIdentifier) { // .app ichida emas (test) — UserNotifications ishlamaydi
      goNotifyFallback((char *)title, (char *)body);
      return;
    }
    UNUserNotificationCenter *c = UNUserNotificationCenter.currentNotificationCenter;
    [c requestAuthorizationWithOptions:UNAuthorizationOptionAlert completionHandler:^(BOOL ok, NSError *err) {
      if (ok) {
        UNMutableNotificationContent *n = [UNMutableNotificationContent new];
        n.title = t;
        n.body = b;
        [c addNotificationRequest:[UNNotificationRequest requestWithIdentifier:NSUUID.UUID.UUIDString content:n trigger:nil] withCompletionHandler:nil];
        return;
      }
      [c getNotificationSettingsWithCompletionHandler:^(UNNotificationSettings *s) {
        // Foydalanuvchi o'zi rad etgan bo'lsa — hurmat qilamiz
        if (s.authorizationStatus != UNAuthorizationStatusDenied) goNotifyFallback((char *)t.UTF8String, (char *)b.UTF8String);
      }];
    }];
  }
}

@interface FGReopen : NSObject
@end
@implementation FGReopen
- (void)reopen:(NSAppleEventDescriptor *)e reply:(NSAppleEventDescriptor *)r { goReopen(); }
@end

static FGReopen *reopener;
static id activity;

void fgSetup(void) {
  dispatch_async(dispatch_get_main_queue(), ^{
    activity = [NSProcessInfo.processInfo beginActivityWithOptions:NSActivityUserInitiatedAllowingIdleSystemSleep reason:@"FocusGate"];
    reopener = [FGReopen new];
    [NSAppleEventManager.sharedAppleEventManager setEventHandler:reopener andSelector:@selector(reopen:reply:) forEventClass:kCoreEventClass andEventID:kAEReopenApplication];
  });
}
