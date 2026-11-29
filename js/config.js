window.TB_CONFIG = {

  provider: 'gemini',
  providers: {
    gemini:     { label: 'Google Gemini',  models: ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.1-flash-lite'] },
    groq:       { label: 'Groq (Llama vision)', base: 'https://api.groq.com/openai/v1',
                  models: ['meta-llama/llama-4-scout-17b-16e-instruct'] },
    openrouter: { label: 'OpenRouter (free router)', base: 'https://openrouter.ai/api/v1', models: ['openrouter/free'] },
    custom:     { label: 'Custom (OpenAI-compatible)', base: '', models: [] }
  },
  geminiApiRevision: '',
  proxyUrl: '',
  geminiProxy: 'https://auitechback-ai.marselonmarselo.workers.dev',
  defaultTts: { engine: 'external', preset: 'gemini' },
  aiTimeoutMs: 20000,

  ttsPresets: {
    gemini:     { label: 'Google Gemini (AI voice, 100+ languages)', kind: 'gemini', model: 'gemini-3.8-flash-tts', voice: 'Kore', base: 'https://generativelanguage.googleapis.com/v1beta' },
    openrouter: { label: 'OpenRouter', base: 'https://openrouter.ai/api/v1', model: 'elevenlabs/eleven-multilingual-v2', voice: '',
                  modelsUrl: 'https://openrouter.ai/api/v1/models?output_modalities=speech' },
    groq:       { label: 'Groq (English / Saudi Arabic)', base: 'https://api.groq.com/openai/v1', model: 'canopylabs/orpheus-v1-english', voice: 'hannah' },
    custom:     { label: 'Custom (OpenAI-compatible)', base: '', model: '', voice: '' }
  },
  ttsTimeoutMs: 20000,

  audioCacheBase: 'audio/ber/',

  hfTtsUrl: '',
  hfToken: '',
  hfTimeoutMs: 8000,


  sttModels: { openrouter: 'openai/whisper-large-v3', groq: 'whisper-large-v3-turbo', custom: 'whisper-1' },

  minQuestions: 3, maxQuestions: 40, defaultQuestions: 10,

  maxImageSide: 1280,
  jpegQuality: 0.82
};

window.TB_LANGS = [
  { code: 'en',  label: 'English',        dir: 'ltr', speech: 'en-US', promptName: 'English' },
  { code: 'fr',  label: 'Français',       dir: 'ltr', speech: 'fr-FR', promptName: 'French' },
  { code: 'ar',  label: 'العربية',        dir: 'rtl', speech: 'ar-SA', promptName: 'Modern Standard Arabic' },
  { code: 'ary', label: 'الدارجة',        dir: 'rtl', speech: 'ar-MA', speechFallback: 'ar-SA',
    promptName: 'Moroccan Arabic (Darija), written in Arabic script' },
  { code: 'es',  label: 'Español',        dir: 'ltr', speech: 'es-ES', promptName: 'Spanish' },
  { code: 'zh',  label: '中文',            dir: 'ltr', speech: 'zh-CN', promptName: 'Simplified Chinese' },
  { code: 'ber', label: 'Tamazight (Latin)', dir: 'ltr', speech: null, hfVoice: true, script: 'Latn',
    promptName: 'Standard Moroccan Tamazight (Central Atlas), written in Latin script (use the letters \u025B \u0263 \u1E25 \u1E6D \u1E0D \u1E5B \u1E63 \u1E93 where the orthography needs them)' },
  { code: 'zgh', label: '\u2D5C\u2D30\u2D4E\u2D30\u2D63\u2D49\u2D56\u2D5C (Tifinagh)', dir: 'ltr', speech: null, hfVoice: true, script: 'Tfng',
    promptName: 'Standard Moroccan Tamazight (IRCAM orthography), written ONLY in Tifinagh script (Unicode block U+2D30-U+2D7F, no Latin letters except digits)' }
];
