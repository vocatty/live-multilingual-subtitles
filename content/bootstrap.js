(function bootstrapContentModule() {
  const api = globalThis.browser?.runtime ? globalThis.browser : globalThis.chrome;
  if (!api?.runtime?.getURL) return;
  import(api.runtime.getURL('content/index.js')).catch((err) => {
    console.error('[LiveBilingualSubtitles] Failed to load content module:', err);
  });
})();
