import { extApi } from '../shared/browser-api.js';
import { DEFAULT_SETTINGS, MSG, TRANSLATOR_PROVIDERS } from '../shared/constants.js';
import { resolveUiLanguage, t } from '../shared/i18n.js';
import { validateCustomEndpointUrl } from '../shared/network-policy.js';
import { isSupportedSiteUrl } from '../shared/site-adapter.js';

const el = {
  uiLanguage: document.getElementById('uiLanguage'),
  statusBadge: document.getElementById('statusBadge'),
  toggleBtn: document.getElementById('toggleBtn'),
  feedbackMsg: document.getElementById('feedbackMsg'),
  usageSummary: document.getElementById('usageSummary'),
  usageBar: document.getElementById('usageBar'),
  costEstimate: document.getElementById('costEstimate'),
  resetUsageBtn: document.getElementById('resetUsageBtn'),
  unlockBtn: document.getElementById('unlockBtn'),
  displayMode: document.getElementById('displayMode'),
  targetLanguageField: document.getElementById('targetLanguageField'),
  targetLanguage: document.getElementById('targetLanguage'),
  customLanguageField: document.getElementById('customLanguageField'),
  customTargetLanguage: document.getElementById('customTargetLanguage'),
  latencyModeField: document.getElementById('latencyModeField'),
  latencyMode: document.getElementById('latencyMode'),
  ultraLiveHint: document.getElementById('ultraLiveHint'),
  fontSize: document.getElementById('fontSize'),
  opacityLabel: document.getElementById('opacityLabel'),
  opacity: document.getElementById('opacity'),
  voiceFocusMode: document.getElementById('voiceFocusMode'),
  vadThresholdLabel: document.getElementById('vadThresholdLabel'),
  vadRmsThreshold: document.getElementById('vadRmsThreshold'),
  sttProvider: document.getElementById('sttProvider'),
  geminiSttFields: document.getElementById('geminiSttFields'),
  localSttFields: document.getElementById('localSttFields'),
  sttBaseUrl: document.getElementById('sttBaseUrl'),
  sttApiKey: document.getElementById('sttApiKey'),
  sttModel: document.getElementById('sttModel'),
  testSttBtn: document.getElementById('testSttBtn'),
  apiKey: document.getElementById('apiKey'),
  testKeyBtn: document.getElementById('testKeyBtn'),
  translatorSection: document.getElementById('translatorSection'),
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
let activeUiLang = resolveUiLanguage('auto');
let resetButtonCtrl = null;
let unlockButtonCtrl = null;

function tr(key, params) {
  return t(activeUiLang, key, params);
}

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

function syncSttProviderUI() {
  const isLocalStt = el.sttProvider.value === 'openai_compatible';
  el.geminiSttFields.hidden = isLocalStt;
  el.localSttFields.hidden = !isLocalStt;
  const ultraOpt = el.latencyMode.querySelector('option[value="ultra_live_translate"]');
  if (ultraOpt) ultraOpt.disabled = isLocalStt;
  if (isLocalStt && el.latencyMode.value === 'ultra_live_translate') {
    el.latencyMode.value = 'low_latency';
  }
}

function syncDisplayModeUI() {
  syncSttProviderUI();
  const sourceOnly = el.displayMode.value === 'source_only';
  const isLocalStt = el.sttProvider.value === 'openai_compatible';
  const isUltraLive = !isLocalStt && !sourceOnly && el.latencyMode.value === 'ultra_live_translate' && el.targetLanguage.value !== 'custom';
  el.targetLanguageField.classList.toggle('is-dimmed', sourceOnly);
  el.targetLanguage.disabled = sourceOnly;
  el.latencyModeField.classList.toggle('is-dimmed', sourceOnly);
  el.latencyMode.disabled = sourceOnly;
  el.ultraLiveHint.hidden = sourceOnly || isLocalStt || el.latencyMode.value !== 'ultra_live_translate';
  el.translatorSection.classList.toggle('is-dimmed', sourceOnly || isUltraLive);
  el.customLanguageField.hidden = sourceOnly || el.targetLanguage.value !== 'custom';
}

function syncProviderUI(provider) {
  const meta = TRANSLATOR_PROVIDERS[provider] || TRANSLATOR_PROVIDERS.gemini;
  el.translatorBaseUrlField.hidden = provider !== 'openai_compatible';
  el.translatorModel.placeholder = tr('phModelDefault', { model: meta.defaultModel });

  if (provider === 'gemini') {
    el.translatorKeyLabel.textContent = tr('labelTranslatorKeyGemini');
    el.translatorApiKey.placeholder = tr('phTranslatorKeyGemini');
  } else if (provider === 'openai') {
    el.translatorKeyLabel.textContent = tr('labelTranslatorKeyOpenai');
    el.translatorApiKey.placeholder = 'sk-...';
  } else if (provider === 'claude') {
    el.translatorKeyLabel.textContent = tr('labelTranslatorKeyClaude');
    el.translatorApiKey.placeholder = 'sk-ant-...';
  } else {
    el.translatorKeyLabel.textContent = tr('labelTranslatorKeyCustom');
    el.translatorApiKey.placeholder = tr('phTranslatorKeyCustom');
  }
}

function updateOpacityLabel() {
  const pct = Math.round(Number(el.opacity.value) * 100);
  el.opacityLabel.textContent = tr('labelOpacity', { pct });
}

function updateVadThresholdLabel() {
  const val = Number(el.vadRmsThreshold.value) || DEFAULT_SETTINGS.vadRmsThreshold;
  el.vadThresholdLabel.textContent = tr('labelVadThreshold', { val: val.toFixed(3) });
}

function applyUiLanguage(uiLangPref) {
  activeUiLang = resolveUiLanguage(uiLangPref);
  document.documentElement.lang = activeUiLang;
  document.title = tr('appTitle');

  for (const node of document.querySelectorAll('[data-i18n]')) {
    node.textContent = tr(node.dataset.i18n);
  }
  for (const node of document.querySelectorAll('[data-i18n-placeholder]')) {
    node.placeholder = tr(node.dataset.i18nPlaceholder);
  }

  updateOpacityLabel();
  updateVadThresholdLabel();
  syncProviderUI(el.translatorProvider.value || 'gemini');
  resetButtonCtrl?.updateLabels(tr('btnResetUsage'), tr('btnResetUsageConfirm'));
  unlockButtonCtrl?.updateLabels(tr('btnUnlockQuota'), tr('btnUnlockQuotaConfirm'));
}

async function requestSingleOriginPermission(rawUrl) {
  const check = validateCustomEndpointUrl(rawUrl);
  if (!check.ok) {
    showFeedback(tr(check.errorKey), 'error');
    return false;
  }
  if (!extApi?.permissions?.contains || !extApi?.permissions?.request) return true;
  const already = await extApi.permissions.contains({ origins: [check.originPattern] });
  if (already) return true;
  const granted = await extApi.permissions.request({ origins: [check.originPattern] });
  if (!granted) {
    showFeedback(tr('msgPermissionRequired', { origin: check.originPattern }), 'error');
    return false;
  }
  return true;
}

async function ensureCustomOriginPermission(settings) {
  if (settings.sttProvider === 'openai_compatible' && String(settings.sttBaseUrl || '').trim()) {
    if (!(await requestSingleOriginPermission(settings.sttBaseUrl))) return false;
  }
  if (settings.displayMode === 'source_only') return true;
  if (settings.sttProvider !== 'openai_compatible' && settings.latencyMode === 'ultra_live_translate' && settings.targetLanguage !== 'custom') {
    return true;
  }
  if (settings.translatorProvider === 'openai_compatible' && String(settings.translatorBaseUrl || '').trim()) {
    if (!(await requestSingleOriginPermission(settings.translatorBaseUrl))) return false;
  }
  return true;
}

function renderDynamicStatus(state, settings) {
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
    el.statusBadge.textContent = tr('badgeStoppedLimit');
    el.statusBadge.classList.add('badge-error');
  } else if (isRunningHere) {
    el.statusBadge.textContent = state.sessionState === 'CONNECTING' ? tr('badgeConnecting') : tr('badgeActive');
    el.statusBadge.classList.add('badge-active');
  } else if (state.status === 'WARNING_80') {
    el.statusBadge.textContent = tr('badgeWarn80');
    el.statusBadge.classList.add('badge-warn');
  } else {
    el.statusBadge.textContent = tr('badgeReady');
    el.statusBadge.classList.add('badge-idle');
  }

  const isSupportedTab = isSupportedSiteUrl(currentTab?.url);
  if (isRunningHere) {
    el.toggleBtn.textContent = tr('btnStop');
    el.toggleBtn.classList.add('is-stop');
    el.toggleBtn.disabled = false;
  } else {
    el.toggleBtn.textContent = isSupportedTab ? tr('btnStart') : tr('btnNeedYouTube');
    el.toggleBtn.classList.remove('is-stop');
    el.toggleBtn.disabled = !isSupportedTab;
  }

  if (settings.mode === 'budget') {
    el.usageSummary.textContent = tr('usageBudgetSummary', {
      cost,
      maxUsd: Number(settings.dailyMaxUsd).toFixed(2),
      pct,
    });
  } else {
    el.usageSummary.textContent = tr('usageFreeSummary', {
      mins,
      maxMin: settings.dailyMaxMinutes,
      reqs,
      maxReq: settings.dailyMaxRequests,
    });
  }

  el.usageBar.style.width = `${pct}%`;
  el.usageBar.className = 'progress-fill';
  if (ratio >= 1 || state.status === 'QUOTA_EXHAUSTED') el.usageBar.classList.add('is-danger');
  else if (ratio >= 0.8) el.usageBar.classList.add('is-warn');

  el.costEstimate.textContent = tr('costEstimate', { cost });
  el.unlockBtn.hidden = !usage.quotaExhausted;
}

function renderState(state) {
  currentState = state;
  const settings = { ...DEFAULT_SETTINGS, ...(state.settings || {}) };

  el.uiLanguage.value = settings.uiLanguage || 'auto';
  el.displayMode.value = settings.displayMode || 'bilingual';
  el.targetLanguage.value = settings.targetLanguage || 'zh-Hant';
  el.customTargetLanguage.value = settings.customTargetLanguage || '';
  el.latencyMode.value = settings.latencyMode || 'low_latency';
  el.fontSize.value = settings.fontSize || 'medium';
  el.opacity.value = settings.opacity;
  el.voiceFocusMode.checked = Boolean(settings.voiceFocusMode);
  el.vadRmsThreshold.value = Number.isFinite(Number(settings.vadRmsThreshold))
    ? Number(settings.vadRmsThreshold)
    : DEFAULT_SETTINGS.vadRmsThreshold;

  el.sttProvider.value = settings.sttProvider || 'gemini';
  el.sttBaseUrl.value = settings.sttBaseUrl || '';
  el.sttApiKey.value = settings.sttApiKey || '';
  el.sttModel.value = settings.sttModel || '';
  el.apiKey.value = settings.apiKey || '';
  el.translatorProvider.value = settings.translatorProvider || 'gemini';
  el.translatorApiKey.value = settings.translatorApiKey || '';
  el.translatorModel.value = settings.translatorModel || '';
  el.translatorBaseUrl.value = settings.translatorBaseUrl || '';

  for (const r of el.modeRadios) {
    r.checked = r.value === settings.mode;
  }
  syncModeVisibility(settings.mode);
  el.dailyMaxMinutes.value = settings.dailyMaxMinutes;
  el.dailyMaxRequests.value = settings.dailyMaxRequests;
  el.dailyMaxUsd.value = settings.dailyMaxUsd;

  applyUiLanguage(el.uiLanguage.value);
  syncDisplayModeUI();
  renderDynamicStatus(state, settings);
}

function collectSettingsFromForm() {
  return {
    uiLanguage: el.uiLanguage.value || 'auto',
    sttProvider: el.sttProvider.value || 'gemini',
    sttBaseUrl: el.sttBaseUrl.value.trim(),
    sttApiKey: el.sttApiKey.value.trim(),
    sttModel: el.sttModel.value.trim(),
    apiKey: el.apiKey.value.trim(),
    latencyMode: el.latencyMode.value || 'low_latency',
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
    voiceFocusMode: Boolean(el.voiceFocusMode.checked),
    vadRmsThreshold: Math.min(0.06, Math.max(0.004, Number(el.vadRmsThreshold.value) || DEFAULT_SETTINGS.vadRmsThreshold)),
  };
}

async function refreshState() {
  const tabs = await extApi.tabs.query({ active: true, currentWindow: true });
  currentTab = tabs[0] || null;
  const state = await extApi.runtime.sendMessage({ type: MSG.GET_STATE });
  if (state) renderState(state);
}

function bindInlineTwoStepButton(button, defaultText, confirmText, onConfirmed) {
  let armed = false;
  let timer = null;
  let curDefault = defaultText;
  let curConfirm = confirmText;

  function disarm() {
    armed = false;
    button.textContent = curDefault;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  }

  button.addEventListener('click', async () => {
    if (!armed) {
      armed = true;
      button.textContent = curConfirm;
      timer = setTimeout(disarm, 3500);
      return;
    }
    disarm();
    await onConfirmed();
  });

  return {
    updateLabels(nextDefault, nextConfirm) {
      curDefault = nextDefault;
      curConfirm = nextConfirm;
      button.textContent = armed ? curConfirm : curDefault;
    },
  };
}

resetButtonCtrl = bindInlineTwoStepButton(
  el.resetUsageBtn,
  tr('btnResetUsage'),
  tr('btnResetUsageConfirm'),
  async () => {
    const res = await extApi.runtime.sendMessage({ type: MSG.RESET_USAGE });
    if (res?.state) renderState(res.state);
    showFeedback(tr('msgResetDone'), 'ok');
  },
);

unlockButtonCtrl = bindInlineTwoStepButton(
  el.unlockBtn,
  tr('btnUnlockQuota'),
  tr('btnUnlockQuotaConfirm'),
  async () => {
    const res = await extApi.runtime.sendMessage({ type: MSG.UNLOCK_QUOTA });
    if (res?.state) renderState(res.state);
    showFeedback(tr('msgUnlocked'), 'ok');
  },
);

el.uiLanguage.addEventListener('change', async () => {
  applyUiLanguage(el.uiLanguage.value);
  const settings = collectSettingsFromForm();
  if (currentState) renderDynamicStatus(currentState, settings);
  const res = await extApi.runtime.sendMessage({ type: MSG.SAVE_SETTINGS, settings });
  if (res?.ok && res.state) currentState = res.state;
});

for (const r of el.modeRadios) {
  r.addEventListener('change', () => syncModeVisibility(getSelectedMode()));
}

el.sttProvider.addEventListener('change', syncDisplayModeUI);
el.displayMode.addEventListener('change', syncDisplayModeUI);
el.targetLanguage.addEventListener('change', syncDisplayModeUI);
el.latencyMode.addEventListener('change', syncDisplayModeUI);
el.translatorProvider.addEventListener('change', () => syncProviderUI(el.translatorProvider.value));
el.opacity.addEventListener('input', updateOpacityLabel);
el.vadRmsThreshold.addEventListener('input', updateVadThresholdLabel);

async function pushAudioFilterNow() {
  const settings = collectSettingsFromForm();
  const res = await extApi.runtime.sendMessage({ type: MSG.SAVE_SETTINGS, settings });
  if (res?.ok && res.state) currentState = res.state;
}
el.voiceFocusMode.addEventListener('change', pushAudioFilterNow);
el.vadRmsThreshold.addEventListener('change', pushAudioFilterNow);

el.testSttBtn.addEventListener('click', async () => {
  const settings = collectSettingsFromForm();
  if (!(await requestSingleOriginPermission(settings.sttBaseUrl))) return;
  showFeedback(tr('msgTestingStt'));
  const res = await extApi.runtime.sendMessage({ type: MSG.TEST_STT, settings });
  if (res?.ok) {
    showFeedback(res.message || tr('msgTestSuccess'), 'ok');
  } else {
    showFeedback(res?.error || tr('msgTestFailed'), 'error');
  }
});

el.saveBtn.addEventListener('click', async () => {
  const settings = collectSettingsFromForm();
  if (!(await ensureCustomOriginPermission(settings))) return;
  const res = await extApi.runtime.sendMessage({ type: MSG.SAVE_SETTINGS, settings });
  if (res?.ok) {
    renderState(res.state);
    showFeedback(tr('msgSaved'), 'ok');
  } else {
    showFeedback(res?.error || tr('msgSaveFailed'), 'error');
  }
});

el.testKeyBtn.addEventListener('click', async () => {
  const key = el.apiKey.value.trim();
  showFeedback(tr('msgTestingSpeech'));
  const res = await extApi.runtime.sendMessage({
    type: MSG.TEST_API_KEY,
    apiKey: key,
    uiLanguage: el.uiLanguage.value,
  });
  if (res?.ok) {
    showFeedback(res.message || tr('msgTestSuccess'), 'ok');
  } else {
    showFeedback(res?.error || tr('msgTestFailed'), 'error');
  }
});

el.testTranslatorBtn.addEventListener('click', async () => {
  const settings = collectSettingsFromForm();
  if (!(await ensureCustomOriginPermission(settings))) return;
  showFeedback(tr('msgTestingTranslator'));
  const res = await extApi.runtime.sendMessage({ type: MSG.TEST_TRANSLATOR, settings });
  if (res?.ok) {
    showFeedback(res.message || tr('msgTestSuccess'), 'ok');
  } else {
    showFeedback(res?.error || tr('msgTestFailed'), 'error');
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
    showFeedback(tr('msgStopped'), 'info');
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
    showFeedback(tr('msgStarted'), 'ok');
    await refreshState();
  } else {
    showFeedback(res?.error || tr('msgTestFailed'), 'error');
    await refreshState();
  }
});

applyUiLanguage('auto');
refreshState().catch((err) => {
  showFeedback(tr('msgReadStateFailed', { err: err?.message || '' }), 'error');
});
