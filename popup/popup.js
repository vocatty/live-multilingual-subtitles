import { extApi } from '../shared/browser-api.js';
import { DEFAULT_SETTINGS, MSG, TRANSLATOR_PROVIDERS } from '../shared/constants.js';

const el = {
  statusBadge: document.getElementById('statusBadge'),
  toggleBtn: document.getElementById('toggleBtn'),
  feedbackMsg: document.getElementById('feedbackMsg'),
  usageSummary: document.getElementById('usageSummary'),
  usageBar: document.getElementById('usageBar'),
  costEstimate: document.getElementById('costEstimate'),
  resetUsageBtn: document.getElementById('resetUsageBtn'),
  unlockBtn: document.getElementById('unlockBtn'),
  targetLanguage: document.getElementById('targetLanguage'),
  customLanguageField: document.getElementById('customLanguageField'),
  customTargetLanguage: document.getElementById('customTargetLanguage'),
  displayMode: document.getElementById('displayMode'),
  fontSize: document.getElementById('fontSize'),
  opacity: document.getElementById('opacity'),
  opacityValue: document.getElementById('opacityValue'),
  apiKey: document.getElementById('apiKey'),
  testKeyBtn: document.getElementById('testKeyBtn'),
  translatorProvider: document.getElementById('translatorProvider'),
  translatorBaseUrlField: document.getElementById('translatorBaseUrlField'),
  translatorBaseUrl: document.getElementById('translatorBaseUrl'),
  translatorKeyLabel: document.getElementById('translatorKeyLabel'),
  translatorApiKey: document.getElementById('translatorApiKey'),
  testTranslatorBtn: document.getElementById('testTranslatorBtn'),
  translatorModel: document.getElementById('translatorModel'),
  modeRadios: document.querySelectorAll('input[name="budgetMode"]'),
  freeModeFields: document.getElementById('freeModeFields'),
  budgetModeFields: document.getElementById('budgetModeFields'),
  dailyMaxMinutes: document.getElementById('dailyMaxMinutes'),
  dailyMaxRequests: document.getElementById('dailyMaxRequests'),
  dailyMaxUsd: document.getElementById('dailyMaxUsd'),
  saveBtn: document.getElementById('saveBtn'),
};

let currentState = null;
let currentTab = null;

function showFeedback(text, kind = 'info') {
  el.feedbackMsg.hidden = !text;
  el.feedbackMsg.textContent = text || '';
  el.feedbackMsg.className = 'feedback';
  if (kind === 'error') el.feedbackMsg.classList.add('is-error');
  if (kind === 'ok') el.feedbackMsg.classList.add('is-ok');
}

function getSelectedMode() {
  for (const r of el.modeRadios) {
    if (r.checked) return r.value;
  }
  return 'free';
}

function syncModeVisibility(mode) {
  el.freeModeFields.hidden = mode !== 'free';
  el.budgetModeFields.hidden = mode !== 'budget';
}

function syncLanguageVisibility(langCode) {
  el.customLanguageField.hidden = langCode !== 'custom';
}

function syncProviderUI(provider) {
  const meta = TRANSLATOR_PROVIDERS[provider] || TRANSLATOR_PROVIDERS.gemini;
  el.translatorBaseUrlField.hidden = provider !== 'openai_compatible';
  el.translatorModel.placeholder = `預設：${meta.defaultModel}（可自填模型名）`;

  if (provider === 'gemini') {
    el.translatorKeyLabel.textContent = '翻譯 API Key（留空即共用上方 Gemini Key）';
    el.translatorApiKey.placeholder = '留空則共用上方 Gemini Key';
  } else if (provider === 'openai') {
    el.translatorKeyLabel.textContent = 'OpenAI (ChatGPT) API Key';
    el.translatorApiKey.placeholder = 'sk-...';
  } else if (provider === 'claude') {
    el.translatorKeyLabel.textContent = 'Anthropic (Claude) API Key';
    el.translatorApiKey.placeholder = 'sk-ant-...';
  } else {
    el.translatorKeyLabel.textContent = '自訂端點 API Key（本機 Ollama 可留空）';
    el.translatorApiKey.placeholder = '輸入端點 API Key（免金鑰服務可留空）';
  }
}

async function ensureCustomOriginPermission(settings) {
  if (settings.translatorProvider !== 'openai_compatible') return true;
  const raw = String(settings.translatorBaseUrl || '').trim();
  if (!raw) return true;
  let originPattern;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
      showFeedback('自訂端點僅支援 HTTPS 或本機 localhost / 127.0.0.1', 'error');
      return false;
    }
    originPattern = `${parsed.origin}/*`;
  } catch {
    showFeedback('自訂端點 Base URL 格式不正確', 'error');
    return false;
  }

  if (!extApi?.permissions?.contains || !extApi?.permissions?.request) return true;
  const already = await extApi.permissions.contains({ origins: [originPattern] });
  if (already) return true;
  const granted = await extApi.permissions.request({ origins: [originPattern] });
  if (!granted) {
    showFeedback(`需要授予連線權限（${originPattern}）才能呼叫自訂翻譯端點`, 'error');
    return false;
  }
  return true;
}

function renderState(state) {
  currentState = state;
  const settings = { ...DEFAULT_SETTINGS, ...(state.settings || {}) };
  const usage = state.usage || {};
  const ratio = Math.min(1, Math.max(0, Number(state.usageRatio) || 0));
  const pct = Math.round(ratio * 100);
  const mins = ((usage.audioSeconds || 0) / 60).toFixed(1);
  const reqs = usage.translateRequests || 0;
  const cost = (Number(state.estimatedCostUsd) || 0).toFixed(3);

  el.statusBadge.className = 'badge';
  const isRunningHere = Boolean(
    currentTab && state.activeTabId === currentTab.id &&
    (state.sessionState === 'ACTIVE' || state.sessionState === 'CONNECTING' || state.sessionState === 'PAUSED'),
  );

  if (state.status === 'QUOTA_EXHAUSTED' || state.status === 'LIMIT_REACHED') {
    el.statusBadge.textContent = '已達上限停機';
    el.statusBadge.classList.add('badge-error');
  } else if (isRunningHere) {
    el.statusBadge.textContent = state.sessionState === 'CONNECTING' ? '連線中' : '翻譯中';
    el.statusBadge.classList.add('badge-active');
  } else if (state.status === 'WARNING_80') {
    el.statusBadge.textContent = '額度逾 80%';
    el.statusBadge.classList.add('badge-warn');
  } else {
    el.statusBadge.textContent = '就緒';
    el.statusBadge.classList.add('badge-idle');
  }

  const isYouTubeTab = Boolean(currentTab?.url?.startsWith('https://www.youtube.com/'));
  if (isRunningHere) {
    el.toggleBtn.textContent = '■ 停止翻譯';
    el.toggleBtn.classList.add('is-stop');
    el.toggleBtn.disabled = false;
  } else {
    el.toggleBtn.textContent = isYouTubeTab ? '▶ 開始翻譯目前直播' : '請先切換至 YouTube 分頁';
    el.toggleBtn.classList.remove('is-stop');
    el.toggleBtn.disabled = !isYouTubeTab;
  }

  if (settings.mode === 'budget') {
    el.usageSummary.textContent = `$${cost} / $${Number(settings.dailyMaxUsd).toFixed(2)} USD (${pct}%)`;
  } else {
    el.usageSummary.textContent = `${mins} / ${settings.dailyMaxMinutes} 分｜${reqs} / ${settings.dailyMaxRequests} 次`;
  }
  el.usageBar.style.width = `${pct}%`;
  el.usageBar.className = 'progress-fill';
  if (ratio >= 1 || state.status === 'QUOTA_EXHAUSTED') el.usageBar.classList.add('is-danger');
  else if (ratio >= 0.8) el.usageBar.classList.add('is-warn');

  el.costEstimate.textContent = `估算費用：約 $${cost} USD（僅供參考）`;
  el.unlockBtn.hidden = !usage.quotaExhausted;

  el.targetLanguage.value = settings.targetLanguage || 'zh-Hant';
  el.customTargetLanguage.value = settings.customTargetLanguage || '';
  syncLanguageVisibility(el.targetLanguage.value);
  el.displayMode.value = settings.displayMode || 'bilingual';
  el.fontSize.value = settings.fontSize || 'medium';
  el.opacity.value = settings.opacity;
  el.opacityValue.textContent = `${Math.round(Number(settings.opacity) * 100)}%`;

  el.apiKey.value = settings.apiKey || '';
  el.translatorProvider.value = settings.translatorProvider || 'gemini';
  el.translatorApiKey.value = settings.translatorApiKey || '';
  el.translatorModel.value = settings.translatorModel || '';
  el.translatorBaseUrl.value = settings.translatorBaseUrl || '';
  syncProviderUI(el.translatorProvider.value);

  for (const r of el.modeRadios) {
    r.checked = r.value === settings.mode;
  }
  syncModeVisibility(settings.mode);
  el.dailyMaxMinutes.value = settings.dailyMaxMinutes;
  el.dailyMaxRequests.value = settings.dailyMaxRequests;
  el.dailyMaxUsd.value = settings.dailyMaxUsd;
}

function collectSettingsFromForm() {
  return {
    apiKey: el.apiKey.value.trim(),
    translatorProvider: el.translatorProvider.value || 'gemini',
    translatorApiKey: el.translatorApiKey.value.trim(),
    translatorModel: el.translatorModel.value.trim(),
    translatorBaseUrl: el.translatorBaseUrl.value.trim(),
    targetLanguage: el.targetLanguage.value || 'zh-Hant',
    customTargetLanguage: el.customTargetLanguage.value.trim(),
    displayMode: el.displayMode.value || 'bilingual',
    mode: getSelectedMode(),
    dailyMaxMinutes: Math.max(1, Number(el.dailyMaxMinutes.value) || DEFAULT_SETTINGS.dailyMaxMinutes),
    dailyMaxRequests: Math.max(1, Number(el.dailyMaxRequests.value) || DEFAULT_SETTINGS.dailyMaxRequests),
    dailyMaxUsd: Math.max(0.01, Number(el.dailyMaxUsd.value) || DEFAULT_SETTINGS.dailyMaxUsd),
    fontSize: el.fontSize.value || 'medium',
    opacity: Math.min(1, Math.max(0.3, Number(el.opacity.value) || 0.8)),
  };
}

async function refreshState() {
  const tabs = await extApi.tabs.query({ active: true, currentWindow: true });
  currentTab = tabs[0] || null;
  const state = await extApi.runtime.sendMessage({ type: MSG.GET_STATE });
  if (state) renderState(state);
}

for (const r of el.modeRadios) {
  r.addEventListener('change', () => syncModeVisibility(getSelectedMode()));
}

el.targetLanguage.addEventListener('change', () => syncLanguageVisibility(el.targetLanguage.value));
el.translatorProvider.addEventListener('change', () => syncProviderUI(el.translatorProvider.value));

el.opacity.addEventListener('input', () => {
  el.opacityValue.textContent = `${Math.round(Number(el.opacity.value) * 100)}%`;
});

el.saveBtn.addEventListener('click', async () => {
  const settings = collectSettingsFromForm();
  if (!(await ensureCustomOriginPermission(settings))) return;
  const res = await extApi.runtime.sendMessage({ type: MSG.SAVE_SETTINGS, settings });
  if (res?.ok) {
    renderState(res.state);
    showFeedback('全部設定已儲存（外觀與字幕模式已即時套用）', 'ok');
  } else {
    showFeedback(res?.error || '儲存失敗', 'error');
  }
});

el.testKeyBtn.addEventListener('click', async () => {
  const key = el.apiKey.value.trim();
  showFeedback('正在測試 Gemini 語音金鑰連線…');
  const res = await extApi.runtime.sendMessage({ type: MSG.TEST_API_KEY, apiKey: key });
  if (res?.ok) {
    showFeedback(res.message || '連線測試成功', 'ok');
  } else {
    showFeedback(res?.error || '連線測試失敗', 'error');
  }
});

el.testTranslatorBtn.addEventListener('click', async () => {
  const settings = collectSettingsFromForm();
  if (!(await ensureCustomOriginPermission(settings))) return;
  showFeedback('正在測試翻譯模型連線…');
  const res = await extApi.runtime.sendMessage({ type: MSG.TEST_TRANSLATOR, settings });
  if (res?.ok) {
    showFeedback(res.message || '翻譯模型測試成功', 'ok');
  } else {
    showFeedback(res?.error || '翻譯模型測試失敗', 'error');
  }
});

el.toggleBtn.addEventListener('click', async () => {
  if (!currentTab) return;
  const isRunningHere = Boolean(
    currentState && currentState.activeTabId === currentTab.id &&
    (currentState.sessionState === 'ACTIVE' || currentState.sessionState === 'CONNECTING' || currentState.sessionState === 'PAUSED'),
  );

  if (isRunningHere) {
    const res = await extApi.runtime.sendMessage({ type: MSG.STOP_SESSION });
    if (res?.state) renderState(res.state);
    showFeedback('已停止翻譯', 'info');
    return;
  }

  const settings = collectSettingsFromForm();
  if (!(await ensureCustomOriginPermission(settings))) return;

  await extApi.runtime.sendMessage({ type: MSG.SAVE_SETTINGS, settings });
  try {
    await extApi.tabs.sendMessage(currentTab.id, { type: MSG.PORT_NAME });
  } catch {
    // 分頁尚未載入 content script 時交由下方錯誤提示處理
  }
  const res = await extApi.runtime.sendMessage({ type: MSG.START_SESSION, tabId: currentTab.id });
  if (res?.ok) {
    showFeedback('已啟動翻譯，字幕將顯示於 YouTube 播放器內', 'ok');
    await refreshState();
  } else {
    showFeedback(res?.error || '啟動失敗', 'error');
    await refreshState();
  }
});

function bindInlineTwoStepButton(button, defaultText, confirmText, onConfirmed) {
  let armed = false;
  let timer = null;

  function disarm() {
    armed = false;
    button.textContent = defaultText;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  }

  button.addEventListener('click', async () => {
    if (!armed) {
      armed = true;
      button.textContent = confirmText;
      timer = setTimeout(disarm, 3500);
      return;
    }
    disarm();
    await onConfirmed();
  });
}

bindInlineTwoStepButton(el.resetUsageBtn, '重設今日計數', '再次點擊確認重設', async () => {
  const res = await extApi.runtime.sendMessage({ type: MSG.RESET_USAGE });
  if (res?.state) renderState(res.state);
  showFeedback('已重設今日本地用量計數', 'ok');
});

bindInlineTwoStepButton(el.unlockBtn, '解除配額鎖定', '再次點擊確認解鎖', async () => {
  const res = await extApi.runtime.sendMessage({ type: MSG.UNLOCK_QUOTA });
  if (res?.state) renderState(res.state);
  showFeedback('已解除配額鎖定', 'ok');
});

refreshState().catch((err) => {
  showFeedback(`讀取狀態失敗：${err?.message || '未知錯誤'}`, 'error');
});
