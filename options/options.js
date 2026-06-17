// options.ts
const _m = (key, subs) => chrome.i18n.getMessage(key, subs) || key;
document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-i18n]').forEach(el => {
        el.textContent = chrome.i18n.getMessage(el.dataset.i18n || '') || el.textContent;
    });
    document.title = _m('optionsTitle');
    loadSettings();
    bindEvents();
});
function loadSettings() {
    chrome.storage.local.get(['apiKey', 'ocrApiKey'], (result) => {
        document.getElementById('apiKey').value = result.apiKey || '';
        document.getElementById('ocrApiKey').value = result.ocrApiKey || '';
    });
}
function bindEvents() {
    document.getElementById('toggleBtn').addEventListener('click', () => {
        const input = document.getElementById('apiKey');
        const btn = document.getElementById('toggleBtn');
        if (input.type === 'password') {
            input.type = 'text';
            btn.textContent = '🙈';
        }
        else {
            input.type = 'password';
            btn.textContent = '👁️';
        }
    });
    document.getElementById('toggleOcrBtn').addEventListener('click', () => {
        const input = document.getElementById('ocrApiKey');
        const btn = document.getElementById('toggleOcrBtn');
        if (input.type === 'password') {
            input.type = 'text';
            btn.textContent = '🙈';
        }
        else {
            input.type = 'password';
            btn.textContent = '👁️';
        }
    });
    document.getElementById('saveBtn').addEventListener('click', () => {
        const apiKey = document.getElementById('apiKey').value.trim();
        const ocrApiKey = document.getElementById('ocrApiKey').value.trim();
        if (!apiKey) {
            showStatus(_m('optionsEnterKey'), 'error');
            return;
        }
        if (!apiKey.startsWith('sk-')) {
            showStatus(_m('optionsBadFormat'), 'error');
            return;
        }
        chrome.storage.local.set({ apiKey, ocrApiKey }, () => {
            if (chrome.runtime.lastError) {
                showStatus(_m('optionsSaveFailed', [chrome.runtime.lastError.message]), 'error');
            }
            else {
                showStatus(_m('optionsSaved'), 'success');
            }
        });
    });
    document.getElementById('apiKey').addEventListener('keydown', (e) => {
        if (e.key === 'Enter')
            document.getElementById('saveBtn').click();
    });
    document.getElementById('ocrApiKey').addEventListener('keydown', (e) => {
        if (e.key === 'Enter')
            document.getElementById('saveBtn').click();
    });
}
function showStatus(msg, type) {
    const el = document.getElementById('saveStatus');
    el.textContent = msg;
    el.style.color = type === 'error' ? '#ef4444' : '#10b981';
    el.classList.add('show');
    setTimeout(() => el.classList.remove('show'), 3000);
}
export {};
