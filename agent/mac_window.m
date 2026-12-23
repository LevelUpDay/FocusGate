// FocusGate oynasi: WKWebView. Yopilganda faqat oyna yo'qoladi, dastur menyu qatorida ishlayveradi.
#import <Cocoa/Cocoa.h>
#import <ApplicationServices/ApplicationServices.h>
#import <WebKit/WebKit.h>
#include "mac_darwin.h"

extern void goDesk(char *msg);

@interface FGWin : NSObject <NSWindowDelegate, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate>
@property(strong) NSWindow *win;
@property(strong) WKWebView *web;
@property(copy) NSString *offline;
@end

static FGWin *shared;

static void addMenu(NSMenu *bar, NSString *title, NSArray *items) {
  NSMenuItem *top = [NSMenuItem new];
  NSMenu *m = [[NSMenu alloc] initWithTitle:title];
  for (NSArray *i in items) {
    if (i.count == 0) { [m addItem:NSMenuItem.separatorItem]; continue; }
    NSMenuItem *x = [m addItemWithTitle:i[0] action:NSSelectorFromString(i[1]) keyEquivalent:i[2]];
    if (i.count > 3) x.keyEquivalentModifierMask = NSEventModifierFlagCommand | NSEventModifierFlagShift;
  }
  top.submenu = m;
  [bar addItem:top];
}

@implementation FGWin
- (void)open:(NSString *)url init:(NSString *)js {
  if (!self.win) {
    if (!NSApp.mainMenu) { // ⌘C, ⌘V, ⌘W ishlashi uchun; ⌘Q oynani yopadi (bloklash to'xtamaydi)
      NSMenu *bar = [NSMenu new];
      addMenu(bar, @"FocusGate", @[ @[ @"Hide FocusGate", @"hide:", @"h" ], @[], @[ @"Close window", @"performClose:", @"q" ] ]);
      addMenu(bar, @"Edit", @[ @[ @"Undo", @"undo:", @"z" ], @[ @"Redo", @"redo:", @"z", @1 ], @[], @[ @"Cut", @"cut:", @"x" ], @[ @"Copy", @"copy:", @"c" ],
                               @[ @"Paste", @"paste:", @"v" ], @[ @"Select All", @"selectAll:", @"a" ] ]);
      addMenu(bar, @"Window", @[ @[ @"Minimize", @"performMiniaturize:", @"m" ], @[ @"Close", @"performClose:", @"w" ] ]);
      NSApp.mainMenu = bar;
    }
    NSRect r = NSMakeRect(0, 0, 1180, 800);
    self.win = [[NSWindow alloc] initWithContentRect:r
                                           styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskClosable | NSWindowStyleMaskMiniaturizable | NSWindowStyleMaskResizable
                                             backing:NSBackingStoreBuffered defer:NO];
    self.win.releasedWhenClosed = NO;
    self.win.title = @"FocusGate";
    self.win.minSize = NSMakeSize(420, 520);
    self.win.delegate = self;
    [self.win center];
    [self.win setFrameAutosaveName:@"FocusGateMain"];
    WKWebViewConfiguration *c = [WKWebViewConfiguration new];
    [c.userContentController addScriptMessageHandler:self name:@"fg"];
    [c.userContentController addUserScript:[[WKUserScript alloc] initWithSource:js injectionTime:WKUserScriptInjectionTimeAtDocumentStart forMainFrameOnly:YES]];
    self.web = [[WKWebView alloc] initWithFrame:r configuration:c];
    self.web.navigationDelegate = self;
    self.web.UIDelegate = self;
    self.web.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    self.win.contentView = self.web;
    [self.web loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:url]]];
  }
  [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular]; // oyna ochiqligida Dock'da ko'rinadi
  if (self.win.miniaturized) [self.win deminiaturize:nil];
  [self.win makeKeyAndOrderFront:nil];
  [NSApp activateIgnoringOtherApps:YES];
}
- (void)windowWillClose:(NSNotification *)n {
  [self.web.configuration.userContentController removeAllUserScripts];
  [self.web.configuration.userContentController removeScriptMessageHandlerForName:@"fg"];
  self.web.navigationDelegate = nil;
  self.web.UIDelegate = nil;
  self.win.delegate = nil;
  self.win.contentView = [NSView new];
  self.web = nil; // xotira bo'shaydi
  self.win = nil;
  [NSApp setActivationPolicy:NSApplicationActivationPolicyAccessory];
}
- (void)userContentController:(WKUserContentController *)c didReceiveScriptMessage:(WKScriptMessage *)m {
  if (m.frameInfo.mainFrame && [m.body isKindOfClass:NSString.class]) goDesk((char *)[m.body UTF8String]);
}
- (void)webView:(WKWebView *)w didFailProvisionalNavigation:(WKNavigation *)n withError:(NSError *)e {
  if (e.code != NSURLErrorCancelled) [w loadHTMLString:self.offline baseURL:nil];
}
- (void)webViewWebContentProcessDidTerminate:(WKWebView *)w { [w reload]; }
- (void)alert:(NSString *)text cancel:(BOOL)cancel done:(void (^)(BOOL))done {
  NSAlert *a = [NSAlert new];
  a.messageText = text;
  [a addButtonWithTitle:@"OK"];
  if (cancel) [a addButtonWithTitle:@"Cancel"];
  [a beginSheetModalForWindow:self.win completionHandler:^(NSModalResponse r) { done(r == NSAlertFirstButtonReturn); }];
}
- (void)webView:(WKWebView *)w runJavaScriptAlertPanelWithMessage:(NSString *)m initiatedByFrame:(WKFrameInfo *)f completionHandler:(void (^)(void))done {
  [self alert:m cancel:NO done:^(BOOL ok) { done(); }];
}
- (void)webView:(WKWebView *)w runJavaScriptConfirmPanelWithMessage:(NSString *)m initiatedByFrame:(WKFrameInfo *)f completionHandler:(void (^)(BOOL))done {
  [self alert:m cancel:YES done:done];
}
- (void)webView:(WKWebView *)w runOpenPanelWithParameters:(WKOpenPanelParameters *)p initiatedByFrame:(WKFrameInfo *)f completionHandler:(void (^)(NSArray<NSURL *> *))done {
  NSOpenPanel *o = NSOpenPanel.openPanel;
  o.allowsMultipleSelection = p.allowsMultipleSelection;
  [o beginSheetModalForWindow:self.win completionHandler:^(NSModalResponse r) { done(r == NSModalResponseOK ? o.URLs : nil); }];
}
@end

void fgWindow(const char *url, const char *init, const char *offline) {
  NSString *u = @(url), *i = @(init), *o = @(offline);
  dispatch_async(dispatch_get_main_queue(), ^{
    if (!shared) shared = [FGWin new];
    shared.offline = o;
    [shared open:u init:i];
  });
}
void fgWinEval(const char *js) {
  NSString *s = @(js);
  dispatch_async(dispatch_get_main_queue(), ^{ [shared.web evaluateJavaScript:s completionHandler:nil]; });
}
int fgWinOpen(void) {
  if (NSThread.isMainThread) return shared.win != nil;
  __block BOOL r = NO;
  dispatch_sync(dispatch_get_main_queue(), ^{ r = shared.win != nil; });
  return r;
}

// ---------- Brauzerdagi manzil ----------
static id axGet(AXUIElementRef el, CFStringRef attr) {
  CFTypeRef v = NULL;
  if (AXUIElementCopyAttributeValue(el, attr, &v) != kAXErrorSuccess) return nil;
  return CFBridgingRelease(v);
}
static NSString *asURL(id v) {
  if ([v isKindOfClass:NSURL.class]) return [v absoluteString];
  return [v isKindOfClass:NSString.class] ? v : nil;
}

char *fgBrowserURL(int32_t pid) {
  @autoreleasepool {
    AXUIElementRef app = AXUIElementCreateApplication(pid);
    if (!app) return strdup("");
    AXUIElementSetMessagingTimeout(app, 0.4);
    id win = axGet(app, kAXFocusedWindowAttribute);
    CFRelease(app);
    if (!win) return strdup("");
    AXUIElementSetMessagingTimeout((__bridge AXUIElementRef)win, 0.4);
    NSString *doc = asURL(axGet((__bridge AXUIElementRef)win, kAXDocumentAttribute));
    if ([doc hasPrefix:@"http"]) return strdup(doc.UTF8String);
    // Kenglik bo'yicha qidiruv: sahifa (AXWebArea) manzili yoki manzil qatori. Sahifaning ichiga kirilmaydi.
    NSMutableArray *q = [NSMutableArray arrayWithObject:win];
    NSDate *until = [NSDate dateWithTimeIntervalSinceNow:0.5];
    for (NSUInteger i = 0; i < q.count && i < 250 && until.timeIntervalSinceNow > 0; i++) {
      AXUIElementRef el = (__bridge AXUIElementRef)q[i];
      NSString *role = axGet(el, kAXRoleAttribute);
      if ([role isEqual:@"AXWebArea"]) {
        NSString *u = asURL(axGet(el, kAXURLAttribute));
        if ([u hasPrefix:@"http"]) return strdup(u.UTF8String);
        continue;
      }
      if ([role isEqual:(__bridge NSString *)kAXTextFieldRole] || [role isEqual:(__bridge NSString *)kAXComboBoxRole]) {
        NSString *v = asURL(axGet(el, kAXValueAttribute));
        if (v.length > 3 && [v containsString:@"."] && ![v containsString:@" "] && ![axGet(el, kAXFocusedAttribute) boolValue]) return strdup(v.UTF8String);
        continue;
      }
      NSArray *kids = axGet(el, kAXChildrenAttribute);
      if ([kids isKindOfClass:NSArray.class]) [q addObjectsFromArray:kids];
    }
    return strdup("");
  }
}
