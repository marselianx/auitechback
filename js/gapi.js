(function () {
  const C = window.TB_CONFIG;
  const PROXY = '__proxy__';
  const GOOGLE = 'https://generativelanguage.googleapis.com';
  window.TB_G = {
    PROXY,
    fallbackKey: () => (C.geminiProxy ? PROXY : ''),
    defaultTts: () => (C.geminiProxy ? C.defaultTts || {} : {}),
    async request(key) {
      if (key !== PROXY) return { base: GOOGLE, headers: { 'x-goog-api-key': key } };
      const tok = window.TBCloud && window.TBCloud.token ? await window.TBCloud.token() : null;
      return { base: C.geminiProxy.replace(/\/+$/, ''), headers: tok ? { Authorization: 'Bearer ' + tok } : {} };
    }
  };
})();
