// ============================================================
//  src/background/index.ts — V2.1 分析篮
// ============================================================
import { callAI, callBatchAI, callBasketAI, callOcrSpace, streamChunks, hashString, parseAndValidate, REQUEST_TIMEOUT_MS, MAX_RETRIES } from './api.js';
import { openPanel, openPanelShortcut, injectContent, extractContent, checkQuota, incrementQuota, checkCache, checkCacheRaw, saveCacheRaw, getCurrentTab } from './services.js';
console.log('[XHS] SW V2.1');
// ---- 菜单 ----
function setupMenus() {
    chrome.contextMenus.removeAll(() => {
        chrome.contextMenus.create({ id: 'xhs-analyze-page', title: '📊 分析当前页面', contexts: ['page'] });
    });
}
setupMenus();
chrome.runtime.onInstalled.addListener((d) => { console.log('[XHS] onInstalled:', d.reason); setupMenus(); });
// ---- 右键 ----
chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId === 'xhs-analyze-page') {
        const url = tab?.url || '';
        const isSearch = /search_result|search\//i.test(url);
        chrome.storage.local.set({ pendingTask: { type: isSearch ? 'xhs_search' : 'xhs_analyze', url } }, () => openPanel(tab));
    }
});
// ---- 快捷键 ----
chrome.commands.onCommand.addListener((command) => {
    if (command === 'analyze-page') {
        getCurrentTab().then((tab) => {
            if (!tab)
                return;
            const url = tab.url || '';
            const isSearch = /search_result|search\//i.test(url);
            chrome.storage.local.set({ pendingTask: { type: isSearch ? 'xhs_search' : 'xhs_analyze', url } }, () => openPanelShortcut(tab));
        });
    }
});
// ---- 消息路由 ----
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.type === 'GET_XHS_CONTENT') {
        getCurrentTab().then(async (tab) => {
            if (!tab?.id) {
                sendResponse({ error: '无标签页' });
                return;
            }
            const tabId = tab.id;
            const ok = await injectContent(tabId);
            if (!ok) {
                sendResponse({ error: '无法注入脚本' });
                return;
            }
            setTimeout(async () => sendResponse(await extractContent(tabId)), 200);
        });
        return true;
    }
    if (message.type === 'SCRAPE_SEARCH_PAGE') {
        getCurrentTab().then(async (tab) => {
            if (!tab?.id) {
                sendResponse({ notes: [] });
                return;
            }
            const tabId = tab.id;
            const ok = await injectContent(tabId);
            if (!ok) {
                sendResponse({ notes: [] });
                return;
            }
            setTimeout(async () => {
                chrome.tabs.sendMessage(tabId, { type: 'SCRAPE_SEARCH_PAGE' }, (res) => sendResponse(res || { notes: [] }));
            }, 200);
        });
        return true;
    }
    if (message.type === 'CHECK_CACHE') {
        checkCache(message.url).then(sendResponse);
        return true;
    }
    if (message.type === 'QUOTA_CHECK') {
        checkQuota().then(sendResponse);
        return true;
    }
    if (message.type === 'GET_API_KEY') {
        chrome.storage.local.get(['apiKey'], (r) => sendResponse({ apiKey: r.apiKey || '' }));
        return true;
    }
    if (message.type === 'OCR_IMAGE') {
        chrome.storage.local.get(['ocrApiKey'], async (r) => {
            try {
                const text = await callOcrSpace(message.imageDataUrl || '', r.ocrApiKey || '');
                sendResponse({ text });
            }
            catch (err) {
                sendResponse({ error: err.message || 'OCR 识别失败' });
            }
        });
        return true;
    }
    if (message.type === 'GET_PENDING_TASK') {
        chrome.storage.local.get(['pendingTask'], (r) => {
            const task = r.pendingTask || null;
            if (task)
                chrome.storage.local.remove('pendingTask');
            sendResponse({ task });
        });
        return true;
    }
    return false;
});
// ---- 端口编排 (单篇/批量/分析篮) ----
chrome.runtime.onConnect.addListener((port) => {
    if (!['xhs-analyze', 'xhs-batch', 'xhs-basket'].includes(port.name))
        return;
    let aborted = false;
    const streamState = { ctrl: null };
    port.onDisconnect.addListener(() => {
        aborted = true;
        streamState.ctrl?.abort();
    });
    if (port.name === 'xhs-analyze') {
        port.onMessage.addListener(async (msg) => {
            if (msg.type !== 'START_ANALYZE' || aborted)
                return;
            await runSingle(port, msg.text, msg.url, streamState, () => aborted);
        });
    }
    if (port.name === 'xhs-batch') {
        port.onMessage.addListener(async (msg) => {
            if (msg.type !== 'START_BATCH' || aborted)
                return;
            if (!msg.notes?.length) {
                port.postMessage({ type: 'ERROR', message: '未选择笔记' });
                return;
            }
            await runBatch(port, msg.notes, streamState, () => aborted);
        });
    }
    if (port.name === 'xhs-basket') {
        port.onMessage.addListener(async (msg) => {
            if (msg.type !== 'START_BASKET' || aborted)
                return;
            if (!msg.items?.length) {
                port.postMessage({ type: 'ERROR', message: '分析篮为空' });
                return;
            }
            await runBasket(port, msg.items, streamState, () => aborted);
        });
    }
});
async function runSingle(port, text, url, streamState, isAborted) {
    const { apiKey } = await chrome.storage.local.get(['apiKey']);
    if (!apiKey) {
        port.postMessage({ type: 'ERROR', message: '请先设置 API Key' });
        return;
    }
    const q = await checkQuota();
    if (q.remaining <= 0) {
        port.postMessage({ type: 'ERROR', message: '今日次数已用完' });
        return;
    }
    const c = await checkCacheRaw(url);
    if (c) {
        port.postMessage({ type: 'CACHED', summary: c.summary });
        return;
    }
    await doStream(port, (signal) => callAI(text, apiKey, signal), async (r) => {
        const p = parseAndValidate(r);
        await saveCacheRaw(url, p);
        await incrementQuota();
        port.postMessage({ type: 'DONE', fullResult: p });
    }, streamState, isAborted);
}
async function runBatch(port, notes, streamState, isAborted) {
    const { apiKey } = await chrome.storage.local.get(['apiKey']);
    if (!apiKey) {
        port.postMessage({ type: 'ERROR', message: '请先设置 API Key' });
        return;
    }
    const q = await checkQuota();
    if (q.remaining < 2) {
        port.postMessage({ type: 'ERROR', message: '次数不足(批量需2次)' });
        return;
    }
    const ck = 'batch_' + notes.map(n => n.url).join('|').slice(0, 200);
    const c = await checkCacheRaw(ck);
    if (c) {
        port.postMessage({ type: 'CACHED', summary: c.summary });
        return;
    }
    await doStream(port, (signal) => callBatchAI(notes.slice(0, 5), apiKey, signal), async (r) => {
        await saveCacheRaw(ck, { raw: r });
        await incrementQuota();
        await incrementQuota();
        port.postMessage({ type: 'DONE', fullResult: { raw: r } });
    }, streamState, isAborted);
}
async function runBasket(port, items, streamState, isAborted) {
    const { apiKey } = await chrome.storage.local.get(['apiKey']);
    if (!apiKey) {
        port.postMessage({ type: 'ERROR', message: '请先设置 API Key' });
        return;
    }
    const q = await checkQuota();
    if (q.remaining < 2) {
        port.postMessage({ type: 'ERROR', message: '次数不足' });
        return;
    }
    const ck = 'basket_' + items.map(i => hashString(`${i.title}\n${i.content}`)).join('|');
    const c = await checkCacheRaw(ck);
    if (c) {
        port.postMessage({ type: 'CACHED', summary: c.summary });
        return;
    }
    await doStream(port, (signal) => callBasketAI(items, apiKey, signal), async (r) => {
        await saveCacheRaw(ck, { raw: r });
        await incrementQuota();
        await incrementQuota();
        port.postMessage({ type: 'DONE', fullResult: { raw: r } });
    }, streamState, isAborted);
}
async function doStream(port, fn, done, streamState, isAborted) {
    let retries = 0;
    while (retries <= MAX_RETRIES) {
        if (isAborted())
            return;
        let tid = null;
        try {
            streamState.ctrl = new AbortController();
            tid = setTimeout(() => streamState.ctrl?.abort(), REQUEST_TIMEOUT_MS);
            if (retries > 0)
                port.postMessage({ type: 'RETRY', attempt: retries, max: MAX_RETRIES });
            const body = await fn(streamState.ctrl.signal);
            if (tid)
                clearTimeout(tid);
            let full = '';
            for await (const c of streamChunks(body)) {
                if (isAborted())
                    break;
                full += c;
                port.postMessage({ type: 'CHUNK', content: c });
            }
            if (isAborted())
                return;
            await done(full);
            streamState.ctrl = null;
            return;
        }
        catch (err) {
            if (tid)
                clearTimeout(tid);
            streamState.ctrl = null;
            if (isAborted())
                return;
            const e = err;
            if (e.name === 'AbortError' && retries < MAX_RETRIES) {
                retries++;
                continue;
            }
            port.postMessage({ type: 'ERROR', message: e.message });
            return;
        }
    }
}
console.log('[XHS] SW 就绪');
