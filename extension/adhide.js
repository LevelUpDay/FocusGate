// Reklama qolgan bo'sh joylarni yashirish: shu sahifada uchragan class va id'lar fonga (adblock.js) aytiladi, u uslub qo'yadi.
(function () {
  if (window.__tlHide) return; window.__tlHide = true;
  const send = (m, cb) => { try { chrome.runtime.sendMessage(m, (r) => { if (!chrome.runtime.lastError && cb) cb(r); }); } catch (e) {} };
  send({ type: 'ad:page' }, (r) => {
    if (!r) return;
    if (r.x && r.x.length && typeof ExtendedCss !== 'undefined') {
      const ok = r.x.filter((x) => { try { return ExtendedCss.validate(x.slice(0, x.lastIndexOf('{')).trim()).ok; } catch (e) { return false; } });
      try { if (ok.length) new ExtendedCss({ cssRules: ok }).apply(); } catch (e) {}
    }
    if (r.g) scan();
  });
  const seen = new Set();
  let fresh = [], timer = 0;
  const tok = (t) => { if (!seen.has(t)) { seen.add(t); fresh.push(t); } };
  function look(el) {
    if (el.id) tok('#' + el.id);
    const c = el.getAttribute && el.getAttribute('class');
    if (c) for (const x of c.split(/\s+/)) if (x) tok('.' + x);
  }
  function flush() { timer = 0; if (fresh.length) { send({ type: 'ad:tok', t: fresh.slice(0, 5000) }); fresh = []; } }
  function scan() {
    document.querySelectorAll('[id],[class]').forEach(look); flush();
    new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === 'attributes') look(m.target);
        else for (const n of m.addedNodes) if (n.nodeType === 1) { look(n); if (n.firstElementChild) n.querySelectorAll('[id],[class]').forEach(look); }
      }
      if (fresh.length && !timer) timer = setTimeout(flush, document.readyState === 'complete' ? 400 : 60);
    }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['id', 'class'] });
  }
})();
