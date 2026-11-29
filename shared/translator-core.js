import {
  DEFAULT_SETTINGS,
  ENDPOINTS,
  TARGET_LANGUAGES,
  TRANSLATOR_PROVIDERS,
} from './constants.js';

const KANA_OR_HANGUL = /[\u3040-\u30ff\u31f0-\u31ff\uac00-\ud7af\u1100-\u11ff]/;
const SIMPLIFIED_UNIQUE = /[这这个们说视频关注频道欢迎谢谢没会对发为与从来时国产经进动问题听点关开实样机让给还过进运边错难现应电体爱党车书长门间]/;
const CJK_CHAR = /[\u4e00-\u9fff]/g;
const LETTER_OR_CJK = /[\p{L}\u4e00-\u9fff]/gu;

export function isLikelyTraditionalChinese(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return false;
  if (KANA_OR_HANGUL.test(trimmed)) return false;
  if (SIMPLIFIED_UNIQUE.test(trimmed)) return false;

  const cjkMatches = trimmed.match(CJK_CHAR) || [];
  const letterMatches = trimmed.match(LETTER_OR_CJK) || [];
  if (letterMatches.length === 0) return false;
  return cjkMatches.length / letterMatches.length >= 0.6;
}

export function resolveTargetLanguage(settings = {}) {
  const code = settings.targetLanguage || DEFAULT_SETTINGS.targetLanguage;
  if (code === 'custom') {
    const custom = String(settings.customTargetLanguage || '').trim();
    return {
      code: 'custom',
      label: custom || '繁體中文（台灣）',
    };
  }
  const found = TARGET_LANGUAGES.find((item) => item.code === code);
  return found || TARGET_LANGUAGES[0];
}

export function resolveTranslatorConfig(settings = {}) {
  const merged = { ...DEFAULT_SETTINGS, ...settings };
  const provider = TRANSLATOR_PROVIDERS[merged.translatorProvider]
    ? merged.translatorProvider
    : 'gemini';
  const meta = TRANSLATOR_PROVIDERS[provider];
  const explicitKey = String(merged.translatorApiKey || '').trim();
  const apiKey = provider === 'gemini'
    ? (explicitKey || String(merged.apiKey || '').trim())
    : explicitKey;
  const model = String(merged.translatorModel || '').trim() || meta.defaultModel;
  const baseUrl = String(merged.translatorBaseUrl || '').trim();
  const target = resolveTargetLanguage(merged);

  return {
    provider,
    apiKey,
    model,
    baseUrl,
    targetLanguageCode: target.code,
    targetLanguageLabel: target.label,
  };
}

export function isAlreadyTargetLanguage(text, targetLangCode = 'zh-Hant', detectedLanguageCode = '') {
  const trimmed = String(text || '').trim();
  if (!trimmed) return false;
  const detected = String(detectedLanguageCode || '').trim().toLowerCase();
  const target = String(targetLangCode || 'zh-Hant').trim().toLowerCase();

  if (target === 'zh-hant') {
    if (detected && !detected.startsWith('zh') && !detected.startsWith('cmn') && !detected.startsWith('yue')) {
      return false;
    }
    return isLikelyTraditionalChinese(trimmed);
  }

  if (target === 'custom' || !detected) return false;
  if (target === 'zh-hans') {
    return detected.includes('hans') || detected === 'zh-cn';
  }

  const detectedPrimary = detected.split('-')[0];
  const targetPrimary = target.split('-')[0];
  return detectedPrimary === targetPrimary;
}

function buildSystemInstruction(targetLanguageLabel) {
  const langLabel = targetLanguageLabel || '繁體中文（台灣）';
  return (
    `你是即時直播字幕翻譯員。請將使用者的直播語音逐字句翻成自然流暢的「${langLabel}」。` +
    '僅輸出翻譯後的目標語言句子本身，不要加上引號、語言標籤、解釋或前後綴。' +
    `若原文已經是「${langLabel}」，直接原樣輸出。`
  );
}

function buildPromptInput(text, history = []) {
  const lines = [];
  const recent = history.slice(-2);
  let contextChars = 0;
  const ctxLines = [];
  for (const pair of recent) {
    const line = `原文：${pair.source}\n譯文：${pair.target}`;
    if (contextChars + line.length <= 200) {
      ctxLines.push(line);
      contextChars += line.length;
    }
  }
  if (ctxLines.length > 0) {
    lines.push('【前文參考（僅供語境銜接，請勿重複翻譯）】');
    lines.push(...ctxLines);
    lines.push('');
  }
  lines.push('【請翻譯此句】');
  lines.push(String(text || '').trim());
  return lines.join('\n');
}

function resolveOpenAiCompatibleUrl(baseUrl) {
  const cleaned = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!cleaned) return ENDPOINTS.OPENAI_CHAT_URL;
  if (/\/chat\/completions$/i.test(cleaned)) return cleaned;
  return `${cleaned}/chat/completions`;
}

export function buildTranslationRequest({
  text,
  history = [],
  provider = 'gemini',
  model,
  baseUrl = '',
  targetLanguageLabel = '繁體中文（台灣）',
  stream = false,
}) {
  const meta = TRANSLATOR_PROVIDERS[provider] || TRANSLATOR_PROVIDERS.gemini;
  const resolvedModel = String(model || '').trim() || meta.defaultModel;
  const systemInstruction = buildSystemInstruction(targetLanguageLabel);
  const promptInput = buildPromptInput(text, history);

  if (provider === 'openai' || provider === 'openai_compatible') {
    const url = provider === 'openai'
      ? ENDPOINTS.OPENAI_CHAT_URL
      : resolveOpenAiCompatibleUrl(baseUrl);
    const body = {
      model: resolvedModel,
      temperature: 0.2,
      messages: [
        { role: 'system', content: systemInstruction },
        { role: 'user', content: promptInput },
      ],
    };
    if (stream) {
      body.stream = true;
      if (provider === 'openai') {
        body.stream_options = { include_usage: true };
      }
    }
    return {
      provider,
      url,
      headers(apiKey) {
        const h = { 'Content-Type': 'application/json' };
        if (String(apiKey || '').trim()) {
          h.Authorization = `Bearer ${String(apiKey).trim()}`;
        }
        return h;
      },
      body,
    };
  }

  if (provider === 'claude') {
    const body = {
      model: resolvedModel,
      max_tokens: 512,
      system: systemInstruction,
      messages: [
        { role: 'user', content: promptInput },
      ],
    };
    if (stream) body.stream = true;
    return {
      provider: 'claude',
      url: ENDPOINTS.ANTHROPIC_MESSAGES_URL,
      headers(apiKey) {
        return {
          'Content-Type': 'application/json',
          'x-api-key': String(apiKey || '').trim(),
          'anthropic-version': ENDPOINTS.ANTHROPIC_VERSION,
          'anthropic-dangerous-direct-browser-access': 'true',
        };
      },
      body,
    };
  }

  const body = {
    model: resolvedModel,
    system_instruction: systemInstruction,
    input: promptInput,
    generation_config: {
      thinking_level: 'minimal',
    },
  };
  if (stream) body.stream = true;

  return {
    provider: 'gemini',
    url: stream ? `${ENDPOINTS.INTERACTIONS_URL}?alt=sse` : ENDPOINTS.INTERACTIONS_URL,
    headers(apiKey) {
      return {
        'Content-Type': 'application/json',
        'x-goog-api-key': String(apiKey || '').trim(),
        'Api-Revision': ENDPOINTS.API_REVISION,
      };
    },
    body,
  };
}

export function parseInteractionResponse(json) {
  let text = '';
  const steps = Array.isArray(json?.steps) ? json.steps : [];
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i];
    if (step?.type === 'model_output' && Array.isArray(step.content)) {
      const parts = step.content
        .filter((part) => part?.type === 'text' && typeof part.text === 'string')
        .map((part) => part.text);
      if (parts.length > 0) {
        text = parts.join('').trim();
        break;
      }
    }
  }
  if (!text && Array.isArray(json?.outputs)) {
    const parts = json.outputs
      .filter((part) => part?.type === 'text' && typeof part.text === 'string')
      .map((part) => part.text);
    text = parts.join('').trim();
  }

  const rawUsage = json?.usage || {};
  return {
    text,
    usage: {
      inputTokens: Number(rawUsage.total_input_tokens ?? rawUsage.input_tokens ?? 0) || 0,
      outputTokens: Number(rawUsage.total_output_tokens ?? rawUsage.output_tokens ?? 0) || 0,
      thoughtTokens: Number(rawUsage.total_thought_tokens ?? rawUsage.thought_tokens ?? 0) || 0,
    },
  };
}

export function parseTranslationResponse(provider, json) {
  if (provider === 'openai' || provider === 'openai_compatible') {
    const content = json?.choices?.[0]?.message?.content;
    const text = typeof content === 'string'
      ? content.trim()
      : Array.isArray(content)
        ? content.filter((p) => typeof p?.text === 'string').map((p) => p.text).join('').trim()
        : '';
    const u = json?.usage || {};
    return {
      text,
      usage: {
        inputTokens: Number(u.prompt_tokens ?? u.input_tokens ?? 0) || 0,
        outputTokens: Number(u.completion_tokens ?? u.output_tokens ?? 0) || 0,
        thoughtTokens: Number(u.completion_tokens_details?.reasoning_tokens ?? 0) || 0,
      },
    };
  }

  if (provider === 'claude') {
    const blocks = Array.isArray(json?.content) ? json.content : [];
    const text = blocks
      .filter((b) => b?.type === 'text' && typeof b.text === 'string')
      .map((b) => b.text)
      .join('')
      .trim();
    const u = json?.usage || {};
    return {
      text,
      usage: {
        inputTokens: Number(u.input_tokens ?? 0) || 0,
        outputTokens: Number(u.output_tokens ?? 0) || 0,
        thoughtTokens: 0,
      },
    };
  }

  return parseInteractionResponse(json);
}

export async function consumeTranslationStream(provider, response, onPartial) {
  const contentType = String(response?.headers?.get?.('content-type') || '').toLowerCase();
  if (!response?.body?.getReader || !contentType.includes('text/event-stream')) {
    const json = await response.json();
    return parseTranslationResponse(provider, json);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let accumulated = '';
  const usage = { inputTokens: 0, outputTokens: 0, thoughtTokens: 0 };

  function processEventBlock(block) {
    const dataLines = [];
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length === 0) return;
    const payloadStr = dataLines.join('\n');
    if (!payloadStr || payloadStr === '[DONE]') return;

    let ev;
    try {
      ev = JSON.parse(payloadStr);
    } catch {
      return;
    }

    if (provider === 'openai' || provider === 'openai_compatible') {
      const delta = ev?.choices?.[0]?.delta?.content;
      if (typeof delta === 'string' && delta.length > 0) {
        accumulated += delta;
        onPartial?.(accumulated.trim());
      }
      if (ev?.usage) {
        usage.inputTokens = Number(ev.usage.prompt_tokens ?? usage.inputTokens) || usage.inputTokens;
        usage.outputTokens = Number(ev.usage.completion_tokens ?? usage.outputTokens) || usage.outputTokens;
        usage.thoughtTokens = Number(ev.usage.completion_tokens_details?.reasoning_tokens ?? usage.thoughtTokens) || usage.thoughtTokens;
      }
      return;
    }

    if (provider === 'claude') {
      if (ev?.type === 'content_block_delta' && ev?.delta?.type === 'text_delta' && typeof ev.delta.text === 'string') {
        accumulated += ev.delta.text;
        onPartial?.(accumulated.trim());
      } else if (ev?.type === 'message_start' && ev?.message?.usage) {
        usage.inputTokens = Number(ev.message.usage.input_tokens ?? usage.inputTokens) || usage.inputTokens;
      } else if (ev?.type === 'message_delta' && ev?.usage) {
        usage.outputTokens = Number(ev.usage.output_tokens ?? usage.outputTokens) || usage.outputTokens;
      }
      return;
    }

    // Gemini Interactions SSE
    if (ev?.event_type === 'step.delta' && ev?.delta?.type === 'text' && typeof ev.delta.text === 'string') {
      accumulated += ev.delta.text;
      onPartial?.(accumulated.trim());
    } else if (ev?.event_type === 'interaction.completed' && ev?.interaction?.usage) {
      const u = ev.interaction.usage;
      usage.inputTokens = Number(u.total_input_tokens ?? u.input_tokens ?? usage.inputTokens) || usage.inputTokens;
      usage.outputTokens = Number(u.total_output_tokens ?? u.output_tokens ?? usage.outputTokens) || usage.outputTokens;
      usage.thoughtTokens = Number(u.total_thought_tokens ?? u.thought_tokens ?? usage.thoughtTokens) || usage.thoughtTokens;
    }
  }

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split(/\r?\n\r?\n/);
    buffer = parts.pop() || '';
    for (const part of parts) {
      if (part.trim()) processEventBlock(part);
    }
  }
  if (buffer.trim()) processEventBlock(buffer);

  return { text: accumulated.trim(), usage };
}

const CLAUSE_PUNCTUATION = /[，、。！？,!?;；]/;

export function createInterimSpeculator({
  nowFn = () => Date.now(),
  minIntervalMs = 550,
  minChars = 14,
  minGrowth = 4,
} = {}) {
  let lastTriggeredAt = 0;
  let lastText = '';

  return {
    shouldSpeculate(text) {
      const cleaned = String(text || '').trim();
      if (!cleaned || cleaned === lastText) return false;
      const now = nowFn();
      if (lastTriggeredAt > 0 && now - lastTriggeredAt < minIntervalMs) return false;

      if (!lastText) {
        return cleaned.length >= minChars || (cleaned.length >= 8 && CLAUSE_PUNCTUATION.test(cleaned));
      }
      return cleaned.length - lastText.length >= minGrowth || CLAUSE_PUNCTUATION.test(cleaned.slice(lastText.length));
    },

    markTriggered(text) {
      lastTriggeredAt = nowFn();
      lastText = String(text || '').trim();
    },

    reset() {
      lastTriggeredAt = 0;
      lastText = '';
    },
  };
}

export function createTranslationQueue({
  translateFn,
  getTargetLanguageCode = () => 'zh-Hant',
  onResult,
  onError,
  maxConcurrent = 2,
  maxPending = 4,
  maxHistory = 2,
}) {
  const pending = [];
  const history = [];
  let active = 0;
  let generation = 0;

  function pump() {
    while (active < maxConcurrent && pending.length > 0) {
      const job = pending.shift();
      const jobGen = generation;
      active += 1;

      let promise;
      try {
        promise = Promise.resolve(translateFn({
          id: job.id,
          text: job.text,
          languageCode: job.languageCode,
          history: history.slice(-maxHistory),
        }));
      } catch (err) {
        promise = Promise.reject(err);
      }

      promise
        .then((res) => {
          active -= 1;
          if (jobGen !== generation) {
            pump();
            return;
          }
          const translatedText = String(res?.text || '').trim();
          if (translatedText) {
            history.push({ source: job.text, target: translatedText });
            if (history.length > maxHistory) history.shift();
          }
          onResult?.({
            id: job.id,
            sourceText: job.text,
            translatedText,
            languageCode: job.languageCode || null,
            usage: res?.usage || { inputTokens: 0, outputTokens: 0, thoughtTokens: 0 },
            skipped: false,
          });
          pump();
        })
        .catch((err) => {
          active -= 1;
          if (jobGen !== generation) {
            pump();
            return;
          }
          onError?.(err, job);
          pump();
        });
    }
  }

  return {
    enqueue({ id, text, languageCode = null }) {
      const cleaned = String(text || '').trim();
      if (!cleaned) return;

      const targetCode = getTargetLanguageCode();
      if (isAlreadyTargetLanguage(cleaned, targetCode, languageCode)) {
        history.push({ source: cleaned, target: cleaned });
        if (history.length > maxHistory) history.shift();
        onResult?.({
          id,
          sourceText: cleaned,
          translatedText: cleaned,
          languageCode: languageCode || targetCode,
          usage: { inputTokens: 0, outputTokens: 0, thoughtTokens: 0 },
          skipped: true,
        });
        return;
      }

      if (pending.length >= maxPending) {
        pending.shift();
      }
      pending.push({ id, text: cleaned, languageCode });
      pump();
    },

    clear() {
      generation += 1;
      pending.length = 0;
      history.length = 0;
    },

    getPendingCount() {
      return pending.length;
    },
  };
}
