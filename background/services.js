// ============================================================
//  src/background/services.ts
//  缓存 / 配额 / 内容注入 / 面板 / i18n 占位
// ============================================================
export const FREE_DAILY_LIMIT = 10;
export const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
// ---- sidePanel ----
let spOkCache = null;
export function sidePanelAvailable() {
    if (spOkCache !== null)
        return spOkCache;
    try {
        spOkCache = !!(chrome.sidePanel && typeof chrome.sidePanel.open === 'function');
    }
    catch {
        spOkCache = false;
    }
    return spOkCache;
}
export function openPanel(tab) {
    if (sidePanelAvailable()) {
        const wid = (tab && typeof tab.windowId === 'number') ? tab.windowId : undefined;
        const opts = typeof wid === 'number' ? { windowId: wid } : {};
        chrome.sidePanel.open(opts, () => {
            if (chrome.runtime.lastError)
                fallbackTab();
        });
    }
    else {
        fallbackTab();
    }
}
export function openPanelShortcut(tab) {
    if (sidePanelAvailable()) {
        const wid = (tab && typeof tab.windowId === 'number') ? tab.windowId : undefined;
        const opts = typeof wid === 'number' ? { windowId: wid } : {};
        chrome.sidePanel.open(opts, () => {
            if (chrome.runtime.lastError)
                console.warn('[XHS] sidePanel failed');
        });
    }
}
function fallbackTab() {
    chrome.tabs.create({ url: chrome.runtime.getURL('sidepanel/sidepanel.html'), active: true });
}
// ---- 内容注入 ----
export async function injectContent(tabId) {
    try {
        await chrome.scripting.executeScript({ target: { tabId }, files: ['content/index.js'] });
        return true;
    }
    catch {
        return false;
    }
}
export function extractContent(tabId) {
    return new Promise((resolve) => {
        chrome.tabs.sendMessage(tabId, { type: 'EXTRACT_XHS_CONTENT' }, (res) => {
            if (chrome.runtime.lastError || !res?.content) {
                resolve({ title: '', content: '', url: '', error: '提取失败' });
            }
            else {
                resolve(res);
            }
        });
    });
}
// ---- 配额 ----
export async function checkQuota() {
    const d = await chrome.storage.local.get(['usageCount', 'usageDate', 'quotaLimit']);
    const today = new Date().toISOString().slice(0, 10);
    if (d.quotaLimit !== FREE_DAILY_LIMIT || d.usageDate !== today) {
        await chrome.storage.local.set({ usageCount: 0, usageDate: today, quotaLimit: FREE_DAILY_LIMIT });
        return { used: 0, limit: FREE_DAILY_LIMIT, remaining: FREE_DAILY_LIMIT };
    }
    const used = d.usageCount || 0;
    return { used, limit: FREE_DAILY_LIMIT, remaining: Math.max(0, FREE_DAILY_LIMIT - used) };
}
export async function incrementQuota() {
    const q = await checkQuota();
    await chrome.storage.local.set({ usageCount: q.used + 1 });
}
// ---- 缓存 ----
async function getCacheStore() {
    const r = await chrome.storage.local.get(['summaryCache']);
    return r.summaryCache || {};
}
async function setCacheStore(cache) {
    const entries = Object.entries(cache).sort((a, b) => b[1].ts - a[1].ts);
    await chrome.storage.local.set({ summaryCache: Object.fromEntries(entries.slice(0, 50)) });
}
export async function checkCacheRaw(url) {
    const cache = await getCacheStore();
    const key = 'url_' + url;
    const entry = cache[key];
    if (!entry)
        return null;
    if (Date.now() - entry.ts > CACHE_TTL_MS) {
        delete cache[key];
        await setCacheStore(cache);
        return null;
    }
    return entry;
}
export async function checkCache(url) {
    const entry = await checkCacheRaw(url);
    return entry ? { hit: true, summary: entry.summary } : { hit: false };
}
export async function saveCacheRaw(url, summary) {
    const cache = await getCacheStore();
    cache['url_' + url] = { summary, ts: Date.now() };
    await setCacheStore(cache);
}
// ---- 工具 ----
export function getCurrentTab() {
    return chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => tab);
}
// ---- i18n 占位 (UI 层使用时替换为 chrome.i18n.getMessage) ----
export const I18N_KEYS = {
    contextMenuAnalyze: 'contextMenuAnalyze',
    quotaExceeded: 'quotaExceeded',
    noApiKey: 'noApiKey',
    textTooShort: 'textTooShort',
    timeoutError: 'timeoutError',
    apiError: 'apiError',
};
