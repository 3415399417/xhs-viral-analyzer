// popup.ts (V2 — 检测搜索页/笔记页)
const _m = (key, subs) => chrome.i18n.getMessage(key, subs) || key;
document.addEventListener('DOMContentLoaded', async () => {
    document.querySelectorAll('[data-i18n]').forEach(el => {
        el.textContent = chrome.i18n.getMessage(el.dataset.i18n || '') || el.textContent;
    });
    await updatePageMode();
    await updateQuota();
    bindEvents();
});
let isSearchPage = false;
async function updatePageMode() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const url = tab?.url || '';
    isSearchPage = /search_result|search\//i.test(url);
    const btn = document.getElementById('analyzePageBtn');
    btn.textContent = isSearchPage ? '📊 分析搜索结果' : '🔍 分析当前笔记';
}
async function updateQuota() {
    return new Promise(r => chrome.runtime.sendMessage({ type: 'QUOTA_CHECK' }, (q) => {
        const el = document.getElementById('quotaDisplay');
        if (el)
            el.textContent = _m('popupQuota', [String(q?.remaining ?? 0), String(q?.limit ?? 10)]);
        r();
    }));
}
function openPanel() {
    if (chrome.sidePanel?.open) {
        chrome.sidePanel.open({}, () => {
            if (chrome.runtime.lastError)
                chrome.tabs.create({ url: chrome.runtime.getURL('sidepanel/sidepanel.html'), active: true });
        });
    }
    else {
        chrome.tabs.create({ url: chrome.runtime.getURL('sidepanel/sidepanel.html'), active: true });
    }
}
function bindEvents() {
    document.getElementById('analyzePageBtn').addEventListener('click', async () => {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        await chrome.storage.local.set({
            pendingTask: { type: isSearchPage ? 'xhs_search' : 'xhs_analyze', url: tab.url || '' }
        });
        openPanel();
        window.close();
    });
    document.getElementById('openPanelBtn').addEventListener('click', async () => {
        await chrome.storage.local.remove('pendingTask');
        openPanel();
        window.close();
    });
    document.getElementById('settingsLink').addEventListener('click', e => {
        e.preventDefault();
        chrome.runtime.openOptionsPage();
        window.close();
    });
}
export {};
