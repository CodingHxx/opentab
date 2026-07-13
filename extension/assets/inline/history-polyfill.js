(function() {
  const originalReplaceState = window.history.replaceState;
  window.history.replaceState = function(...args) {
    try { return originalReplaceState.apply(this, args); } catch (e) { console.warn('replaceState blocked', e); }
  };
  const originalPushState = window.history.pushState;
  window.history.pushState = function(...args) {
    try { return originalPushState.apply(this, args); } catch (e) { console.warn('pushState blocked', e); }
  };
})();