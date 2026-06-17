// ============================================================
//  src/sidepanel/sidepanel.ts — V2.1 分析篮 + 置信度
// ============================================================
const FREE_LIMIT = 10;
const MAX_OCR_IMAGES = 9;
const MAX_OCR_IMAGE_BYTES = 1 * 1024 * 1024;
const st = {
    apiKey: '',
    sourceText: '', sourceUrl: '', sourceType: '',
    isStreaming: false, isBatch: false,
    finalResult: null,
    batchText: '',
    bgPort: null,
    searchNotes: [],
    basket: [],
    ocrImages: []
};
const $ = (s) => document.querySelector(s);
const els = {
    quotaBadge: $('#quotaBadge'),
    apiKeyNotice: $('#apiKeyNotice'), apiKeySettingsBtn: $('#apiKeySettingsBtn'),
    manualInput: $('#manualInput'), textInput: $('#textInput'),
    pasteToggle: $('#pasteToggle'),
    previewArea: $('#previewArea'), previewContent: $('#previewContent'),
    ocrDropZone: $('#ocrDropZone'), ocrFileInput: $('#ocrFileInput'),
    ocrUploadBtn: $('#ocrUploadBtn'), ocrImageList: $('#ocrImageList'),
    ocrRunBtn: $('#ocrRunBtn'), ocrUseBtn: $('#ocrUseBtn'),
    ocrTextOutput: $('#ocrTextOutput'),
    singleAction: $('#singleAction'), analyzeBtn: $('#analyzeBtn'),
    basketBar: $('#basketBar'), basketCount: $('#basketCount'), basketBtn: $('#basketBtn'),
    basketList: $('#basketList'), basketClearBtn: $('#basketClearBtn'),
    addBasketBtn: $('#addBasketBtn'),
    rankingArea: $('#rankingArea'), rankingCount: $('#rankingCount'), rankingList: $('#rankingList'),
    selectAllBtn: $('#selectAllBtn'), batchAnalyzeBtn: $('#batchAnalyzeBtn'),
    loadingArea: $('#loadingArea'), loadingText: $('#loadingText'), loadingSub: $('#loadingSub'),
    resultArea: $('#resultArea'), resultTitle: $('#resultTitle'), cacheBadge: $('#cacheBadge'),
    singleResult: $('#singleResult'), batchResult: $('#batchResult'), batchReport: $('#batchReport'),
    scoreArc: $('#scoreArc'), scoreValue: $('#scoreValue'), scoreDetails: $('#scoreDetails'), typeValue: $('#typeValue'),
    structureCards: $('#structureCards'), triggersList: $('#triggersList'), replicationCard: $('#replicationCard'), templateCard: $('#templateCard'),
    copyBtn: $('#copyBtn'), newBtn: $('#newBtn'),
    errorArea: $('#errorArea'), errorMessage: $('#errorMessage')
};
document.addEventListener('DOMContentLoaded', async () => {
    await loadApiKey();
    await loadBasket();
    await updateQuota();
    await checkPendingTask();
    bindEvents();
    bindOcrEvents();
    els.textInput.addEventListener('input', () => {
        st.sourceText = els.textInput.value.trim();
        if (st.sourceText.length < 10) {
            els.analyzeBtn.disabled = true;
            return;
        }
        st.sourceType = 'note';
        st.sourceUrl = '';
        els.analyzeBtn.disabled = false;
        els.singleAction.classList.remove('hidden');
        els.manualInput.classList.add('hidden');
        els.previewArea.classList.remove('hidden');
        els.previewContent.textContent = st.sourceText.slice(0, 400) + (st.sourceText.length > 400 ? '\n...' : '');
    });
});
function loadApiKey() {
    return new Promise(r => chrome.runtime.sendMessage({ type: 'GET_API_KEY' }, (res) => {
        st.apiKey = res?.apiKey || '';
        updateApiKeyNotice();
        r();
    }));
}
function bindOcrEvents() {
    els.ocrUploadBtn.addEventListener('click', () => els.ocrFileInput.click());
    els.ocrFileInput.addEventListener('change', () => {
        if (els.ocrFileInput.files)
            handleOcrFiles(Array.from(els.ocrFileInput.files));
        els.ocrFileInput.value = '';
    });
    els.ocrDropZone.addEventListener('dragover', (e) => { e.preventDefault(); els.ocrDropZone.classList.add('dragover'); });
    els.ocrDropZone.addEventListener('dragleave', () => els.ocrDropZone.classList.remove('dragover'));
    els.ocrDropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        els.ocrDropZone.classList.remove('dragover');
        if (e.dataTransfer?.files)
            handleOcrFiles(Array.from(e.dataTransfer.files));
    });
    document.addEventListener('paste', (e) => {
        const files = Array.from(e.clipboardData?.files || []).filter(f => f.type.startsWith('image/'));
        if (files.length)
            handleOcrFiles(files);
    });
    els.ocrRunBtn.addEventListener('click', runOcrAll);
    els.ocrUseBtn.addEventListener('click', useOcrTextForAnalysis);
    els.ocrTextOutput.addEventListener('input', updateOcrButtons);
}
function handleOcrFiles(files) {
    const imageFiles = files.filter(f => /^image\/(png|jpe?g|webp)$/i.test(f.type));
    if (!imageFiles.length) {
        showError('请上传 PNG、JPG 或 WebP 图片');
        return;
    }
    const slots = Math.max(0, MAX_OCR_IMAGES - st.ocrImages.length);
    if (slots <= 0) {
        showError('每次最多添加 9 张图片');
        return;
    }
    imageFiles.slice(0, slots).forEach(file => addOcrImage(file));
    if (imageFiles.length > slots)
        showStatus('已达到 9 张图片上限，多余图片未添加');
}
function addOcrImage(file) {
    if (file.size > MAX_OCR_IMAGE_BYTES) {
        showError(file.name + ' 超过 1MB，请压缩或裁剪后再上传。OCR.space 免费 Key 单图限制约 1MB。');
        return;
    }
    const reader = new FileReader();
    const id = 'img_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
    const item = { id, name: file.name || '截图', dataUrl: '', status: 'reading', text: '' };
    st.ocrImages.push(item);
    renderOcrImages();
    reader.onload = () => {
        item.dataUrl = String(reader.result || '');
        item.status = 'ready';
        renderOcrImages();
    };
    reader.onerror = () => {
        item.status = 'error';
        item.error = '图片读取失败';
        renderOcrImages();
    };
    reader.readAsDataURL(file);
}
function renderOcrImages() {
    els.ocrImageList.classList.toggle('hidden', st.ocrImages.length === 0);
    els.ocrImageList.innerHTML = st.ocrImages.map(item => {
        const status = item.status === 'ready' ? '待识别' : item.status === 'reading' ? '读取中' : item.status === 'done' ? '识别完成' : (item.error || '识别失败');
        return '<div class="ocr-image-item"><img class="ocr-thumb" src="' + esc(item.dataUrl || '') + '" alt=""><div><div class="ocr-image-title">' + esc(item.name) + '</div><div class="ocr-image-status">' + esc(status) + '</div></div><button class="ocr-remove" data-id="' + item.id + '" type="button">×</button></div>';
    }).join('');
    els.ocrImageList.querySelectorAll('.ocr-remove').forEach(btn => btn.addEventListener('click', () => {
        const id = btn.dataset.id || '';
        st.ocrImages = st.ocrImages.filter(item => item.id !== id);
        rebuildOcrText();
        renderOcrImages();
    }));
    updateOcrButtons();
}
function updateOcrButtons() {
    const hasReady = st.ocrImages.some(item => item.status === 'ready' || item.status === 'error');
    els.ocrRunBtn.disabled = !hasReady || st.isStreaming;
    els.ocrUseBtn.disabled = els.ocrTextOutput.value.trim().length < 2;
    els.ocrTextOutput.classList.toggle('hidden', els.ocrTextOutput.value.trim().length === 0 && !st.ocrImages.some(item => item.status === 'done'));
}
async function runOcrAll() {
    const targets = st.ocrImages.filter(item => item.dataUrl && item.status !== 'done');
    if (!targets.length)
        return;
    els.ocrRunBtn.disabled = true;
    for (let i = 0; i < targets.length; i++) {
        const item = targets[i];
        item.status = 'reading';
        renderOcrImages();
        els.loadingSub.textContent = 'OCR 识别中 ' + (i + 1) + '/' + targets.length;
        try {
            const res = await new Promise(r => chrome.runtime.sendMessage({ type: 'OCR_IMAGE', imageDataUrl: item.dataUrl }, r));
            if (res?.error)
                throw new Error(res.error);
            item.text = (res?.text || '').trim();
            item.status = 'done';
        }
        catch (err) {
            item.status = 'error';
            item.error = err.message || '识别失败';
        }
        rebuildOcrText();
        renderOcrImages();
    }
    els.loadingSub.textContent = '';
    if (els.ocrTextOutput.value.trim())
        showStatus('图片文字识别完成，可手动修正后分析');
}
function rebuildOcrText() {
    const text = st.ocrImages
        .filter(item => item.text.trim())
        .map((item, i) => '图' + (i + 1) + '：\n' + item.text.trim())
        .join('\n\n');
    if (text)
        els.ocrTextOutput.value = text;
    updateOcrButtons();
}
function useOcrTextForAnalysis() {
    const ocrText = els.ocrTextOutput.value.trim();
    if (!ocrText) {
        showError('请先识别图片文字，或手动粘贴识别结果');
        return;
    }
    const baseText = st.sourceText.trim();
    st.sourceText = [
        baseText ? '网页/手动正文：\n' + baseText : '',
        '图片OCR文字：\n' + ocrText
    ].filter(Boolean).join('\n\n---\n\n');
    st.sourceType = 'note';
    st.sourceUrl = st.sourceUrl || 'ocr_' + hashText(st.sourceText);
    els.previewArea.classList.remove('hidden');
    els.previewContent.textContent = st.sourceText.slice(0, 500) + (st.sourceText.length > 500 ? '\n...' : '');
    els.singleAction.classList.remove('hidden');
    els.rankingArea.classList.add('hidden');
    els.analyzeBtn.disabled = false;
    els.addBasketBtn.classList.remove('hidden');
    showStatus('已合并图片文字，可以开始分析');
}
function updateApiKeyNotice() {
    els.apiKeyNotice.classList.toggle('hidden', !!st.apiKey);
}
async function loadBasket() {
    const r = await chrome.storage.local.get(['analysisBasket']);
    st.basket = r.analysisBasket || [];
    updateBasketUI();
}
async function saveBasket() { await chrome.storage.local.set({ analysisBasket: st.basket }); }
function updateBasketUI() {
    els.basketCount.textContent = String(st.basket.length);
    els.basketBar.classList.toggle('hidden', st.basket.length === 0);
    els.basketList.classList.toggle('hidden', st.basket.length === 0);
    els.basketBtn.disabled = st.basket.length === 0;
    els.basketBtn.textContent = '分析 (' + st.basket.length + ')';
    els.basketList.innerHTML = st.basket.map((item, i) => '<div class="basket-item"><span class="basket-item-title">' + esc(item.title || '未命名笔记') + '</span><button class="basket-remove" data-index="' + i + '" title="移除" type="button">×</button></div>').join('');
    els.basketList.querySelectorAll('.basket-remove').forEach(btn => btn.addEventListener('click', async () => {
        const idx = Number(btn.dataset.index);
        if (!Number.isNaN(idx)) {
            st.basket.splice(idx, 1);
            await saveBasket();
            updateBasketUI();
        }
    }));
}
function updateQuota() {
    return new Promise(r => chrome.runtime.sendMessage({ type: 'QUOTA_CHECK' }, (q) => {
        const rem = q?.remaining ?? FREE_LIMIT;
        els.quotaBadge.textContent = rem + '/' + FREE_LIMIT;
        els.quotaBadge.classList.toggle('low', rem <= 1);
        r();
    }));
}
function checkPendingTask() {
    return new Promise(r => {
        chrome.runtime.sendMessage({ type: 'GET_PENDING_TASK' }, async (res) => {
            if (!res?.task) {
                showManualMode();
                return r();
            }
            st.sourceUrl = res.task.url || '';
            st.sourceType = res.task.type === 'xhs_search' ? 'search' : 'note';
            st.sourceType === 'search' ? await loadSearchNotes() : await loadNoteContent();
            r();
        });
    });
}
chrome.storage.onChanged.addListener((c) => {
    const t = c.pendingTask?.newValue;
    if (t)
        checkPendingTask();
    if (c.apiKey) {
        st.apiKey = c.apiKey.newValue || '';
        updateApiKeyNotice();
    }
});
async function loadSearchNotes() {
    els.loadingArea.classList.remove('hidden');
    els.loadingText.textContent = '正在抓取...';
    chrome.runtime.sendMessage({ type: 'SCRAPE_SEARCH_PAGE' }, (res) => { els.loadingArea.classList.add('hidden'); st.searchNotes = res?.notes || []; renderRanking(); });
}
function renderRanking() {
    els.rankingArea.classList.remove('hidden');
    els.singleAction.classList.add('hidden');
    els.manualInput.classList.add('hidden');
    els.previewArea.classList.add('hidden');
    els.resultArea.classList.add('hidden');
    const notes = st.searchNotes.slice(0, 10);
    els.rankingCount.textContent = notes.length + ' notes';
    if (!notes.length) {
        els.rankingList.innerHTML = '<div class="empty-msg">no notes</div>';
        els.batchAnalyzeBtn.disabled = true;
        return;
    }
    els.rankingList.innerHTML = notes.map((n, i) => {
        const c = n.viralScore.confidence;
        const icon = c === 'high' ? '+' : c === 'medium' ? '~' : '?';
        return '<label class="rank-item ' + (i < 3 ? 'top' : '') + '"><div class="rank-num">' + (i + 1) + '</div><div class="rank-info"><div class="rank-title">' + esc(n.title) + '</div><div class="rank-meta"><span>L ' + fmt(n.likes) + '</span><span>C ' + fmt(n.collects) + '</span><span class="rank-score">' + n.viralScore.score + '</span><span class="rank-conf ' + c + '">' + icon + '</span></div></div><input type="checkbox" class="rank-check" value="' + i + '" ' + (i < 5 ? 'checked' : '') + '></label>';
    }).join('');
    updateBatchBtn();
    els.rankingList.querySelectorAll('.rank-check').forEach(cb => cb.addEventListener('change', updateBatchBtn));
}
function updateBatchBtn() { const c = els.rankingList.querySelectorAll('.rank-check:checked').length; els.batchAnalyzeBtn.disabled = c === 0; els.batchAnalyzeBtn.textContent = 'Batch (' + c + ')'; }
async function loadNoteContent() {
    els.loadingArea.classList.remove('hidden');
    els.loadingText.textContent = 'extracting...';
    chrome.runtime.sendMessage({ type: 'GET_XHS_CONTENT' }, (cr) => {
        els.loadingArea.classList.add('hidden');
        if (cr?.imageNote) {
            showError('image note, paste manually');
            showManualMode();
            return;
        }
        if (cr?.content) {
            st.sourceText = cr.title + '\n\n' + cr.content;
            els.previewArea.classList.remove('hidden');
            els.previewContent.textContent = cr.title + '\n\n' + cr.content.slice(0, 400) + (cr.content.length > 400 ? '\n...' : '');
            els.singleAction.classList.remove('hidden');
            els.rankingArea.classList.add('hidden');
            els.analyzeBtn.disabled = false;
            els.addBasketBtn.classList.remove('hidden');
        }
        else {
            showError('extract failed');
            showManualMode();
        }
    });
}
function togglePaste() {
    if (st.isStreaming)
        return;
    const visible = !els.manualInput.classList.contains('hidden');
    if (visible) {
        els.manualInput.classList.add('hidden');
        els.pasteToggle.classList.remove('active');
        return;
    }
    els.manualInput.classList.remove('hidden');
    els.pasteToggle.classList.add('active');
    els.rankingArea.classList.add('hidden');
    els.singleAction.classList.add('hidden');
    els.previewArea.classList.add('hidden');
    els.resultArea.classList.add('hidden');
    els.errorArea.classList.add('hidden');
    els.textInput.value = '';
    els.textInput.focus();
}
function showManualMode() {
    els.rankingArea.classList.add('hidden');
    els.singleAction.classList.add('hidden');
    els.manualInput.classList.remove('hidden');
    els.textInput.focus();
}
function bindEvents() {
    els.analyzeBtn.addEventListener('click', handleSingle);
    els.batchAnalyzeBtn.addEventListener('click', handleBatch);
    els.basketBtn.addEventListener('click', handleBasket);
    els.addBasketBtn.addEventListener('click', addToBasket);
    els.basketClearBtn.addEventListener('click', async () => { st.basket = []; await saveBasket(); updateBasketUI(); });
    els.apiKeySettingsBtn.addEventListener('click', () => chrome.runtime.openOptionsPage());
    els.selectAllBtn.addEventListener('click', () => { els.rankingList.querySelectorAll('.rank-check').forEach((c, i) => { c.checked = i < 5; }); updateBatchBtn(); });
    els.pasteToggle.addEventListener('click', togglePaste);
    els.copyBtn.addEventListener('click', handleCopy);
    els.newBtn.addEventListener('click', handleNew);
}
function addToBasket() {
    if (!st.sourceText || st.basket.length >= 5)
        return;
    const key = hashText(st.sourceText);
    if (st.basket.some(item => hashText(item.content) === key)) {
        showStatus('这篇已在分析篮里', 'success');
        return;
    }
    st.basket.push({ title: st.sourceText.split('\n')[0].slice(0, 60), content: st.sourceText, url: st.sourceUrl || 'paste_' + key, addedAt: Date.now() });
    saveBasket();
    updateBasketUI();
    showStatus('已加入分析篮');
    setTimeout(() => { els.errorArea.classList.add('hidden'); }, 1500);
}
async function handleSingle() {
    if (st.isStreaming || !st.sourceText)
        return;
    if (!st.apiKey) {
        showMissingApiKey();
        return;
    }
    const q = await new Promise(r => chrome.runtime.sendMessage({ type: 'QUOTA_CHECK' }, r));
    if (q.remaining <= 0) {
        showError('quota exceeded');
        return;
    }
    startStream('xhs-analyze', { type: 'START_ANALYZE', text: st.sourceText, url: st.sourceUrl || 'paste_' + String(Date.now()) });
}
async function handleBatch() {
    if (st.isStreaming)
        return;
    if (!st.apiKey) {
        showMissingApiKey();
        return;
    }
    const checked = Array.from(els.rankingList.querySelectorAll('.rank-check:checked'));
    const selected = checked.map(c => st.searchNotes[parseInt(c.value)]).filter(Boolean);
    if (!selected.length)
        return;
    st.isBatch = true;
    st.batchText = '';
    startStream('xhs-batch', { type: 'START_BATCH', notes: selected.map(n => ({ title: n.title, likes: n.likes, collects: n.collects, url: n.url })) });
}
async function handleBasket() {
    if (st.isStreaming || !st.basket.length)
        return;
    if (!st.apiKey) {
        showMissingApiKey();
        return;
    }
    const q = await new Promise(r => chrome.runtime.sendMessage({ type: 'QUOTA_CHECK' }, r));
    if (q.remaining < 2) {
        showError('quota low');
        return;
    }
    st.isBatch = true;
    st.batchText = '';
    startStream('xhs-basket', { type: 'START_BASKET', items: st.basket });
}
function startStream(portName, msg) {
    setUIState('loading');
    els.loadingText.textContent = 'AI analyzing...';
    st.isStreaming = true;
    st.finalResult = null;
    const port = chrome.runtime.connect({ name: portName });
    st.bgPort = port;
    port.onMessage.addListener((m) => {
        if (m.type === 'CHUNK') {
            if (st.isBatch)
                st.batchText += m.content;
            if (!els.loadingArea.classList.contains('hidden'))
                setUIState('streaming');
        }
        else if (m.type === 'RETRY')
            els.loadingText.textContent = 'retrying...';
        else if (m.type === 'CACHED' || m.type === 'DONE') {
            if (m.type === 'CACHED')
                els.cacheBadge.classList.remove('hidden');
            const result = m.type === 'CACHED' ? m.summary : m.fullResult;
            if (st.isBatch) {
                st.batchText = result?.raw || '';
                renderBatch(st.batchText);
            }
            else {
                st.finalResult = result;
                renderSingle(result);
            }
            if (portName === 'xhs-basket') {
                st.basket = [];
                saveBasket();
                updateBasketUI();
            }
            finishStreaming();
        }
        else if (m.type === 'ERROR') {
            showError(m.message);
            finishStreaming(true);
        }
    });
    port.onDisconnect.addListener(() => { if (st.isStreaming) {
        showError('disconnected');
        finishStreaming(true);
    } });
    port.postMessage(msg);
}
function renderSingle(d) {
    els.resultTitle.textContent = 'Score';
    els.singleResult.classList.remove('hidden');
    els.batchResult.classList.add('hidden');
    const s = d.scores;
    const c = 2 * Math.PI * 42;
    els.scoreArc.setAttribute('stroke-dasharray', ((s.total || 0) / 100) * c + ' ' + c);
    els.scoreValue.textContent = String(s.total || 0);
    els.scoreDetails.innerHTML = ['hook', 'emotion', 'structure', 'replicability'].map(k => '<div class="item"><span>' + { hook: '钩子', emotion: '情绪', structure: '结构', replicability: '可复制' }[k] + '</span><div class="bar"><div class="bar-inner" style="width:' + (s[k] || 0) + '%"></div></div><span>' + (s[k] || 0) + '</span></div>').join('');
    els.typeValue.textContent = d.type || '';
    const st2 = (d.structure || {});
    els.structureCards.innerHTML = ['hook', 'pain', 'method', 'proof', 'result'].map(k => '<div class="struct-card"><div class="label">' + { hook: '🎣 钩子', pain: '😣 痛点', method: '🔧 方法', proof: '✅ 证明', result: '🏆 收益' }[k] + '</div><div class="text">' + esc(st2[k] || '') + '</div></div>').join('');
    els.triggersList.innerHTML = (d.viralTriggers || []).map(t => '<span class="trigger-tag">' + t + '</span>').join('') || '';
    renderReplication(d);
    renderTemplate(d);
    els.addBasketBtn.classList.remove('hidden');
}
function renderReplication(d) {
    const r = d.replication || {};
    const recommendation = r.recommendation || (d.scores?.replicability >= 80 ? '推荐' : d.scores?.replicability >= 60 ? '谨慎推荐' : '不推荐');
    const difficulty = r.difficulty || (d.scores?.replicability >= 80 ? '低' : d.scores?.replicability >= 60 ? '中' : '高');
    const badgeClass = recommendation.includes('不') ? 'no' : recommendation.includes('谨慎') ? 'caution' : 'yes';
    const list = (items) => (items || []).filter(Boolean).map(x => '<li>' + esc(x) + '</li>').join('');
    els.replicationCard.innerHTML =
        '<div class="replication-head"><span class="rep-badge ' + badgeClass + '">' + esc(recommendation) + '</span><span class="rep-difficulty">复刻难度：' + esc(difficulty) + '</span></div>' +
            '<div class="rep-grid">' +
            '<div><strong>值得学</strong><ul>' + (list(r.whyWorthCopying) || '<li>基于当前文本，主要可学习其标题钩子和结构组织。</li>') + '</ul></div>' +
            '<div><strong>别照搬</strong><ul>' + (list(r.risks) || '<li>样本未提供足够证据，避免照搬具体案例、数据或承诺。</li>') + '</ul></div>' +
            '</div>' +
            '<div class="rep-block"><strong>适合谁</strong><p>' + esc((r.bestFor || []).join('、') || '内容创作者、运营、商家可参考，但需替换为自己的真实经验。') + '</p></div>' +
            '<div class="rep-block"><strong>怎么复刻</strong><p>' + esc(r.howToCopy || '保留结构，不照抄表达；替换成自己的场景、证据、步骤和结果。') + '</p></div>';
}
function renderTemplate(d) {
    const t = d.template || {};
    const titleFormula = t.titleFormula || t.title || '';
    const bodyOutline = t.bodyOutline || t.body || '';
    const list = (items) => (items || []).filter(Boolean).map(x => '<li>' + esc(x) + '</li>').join('');
    els.templateCard.innerHTML =
        '<div class="template-block"><span>标题公式</span><strong>' + esc(titleFormula) + '</strong></div>' +
            (t.variables?.length ? '<div class="template-block"><span>可替换变量</span><ul>' + list(t.variables) + '</ul></div>' : '') +
            (t.exampleTitles?.length ? '<div class="template-block"><span>示例标题</span><ul>' + list(t.exampleTitles) + '</ul></div>' : '') +
            (t.openingTemplate ? '<div class="template-block"><span>开头模板</span><p>' + esc(t.openingTemplate) + '</p></div>' : '') +
            '<div class="template-block"><span>正文骨架</span><p>' + esc(bodyOutline).replace(/\n/g, '<br>') + '</p></div>' +
            (t.notes?.length ? '<div class="template-block"><span>注意事项</span><ul>' + list(t.notes) + '</ul></div>' : '');
}
function renderBatch(text) {
    els.resultTitle.textContent = 'Report';
    els.singleResult.classList.add('hidden');
    els.batchResult.classList.remove('hidden');
    let h = esc(text);
    h = h.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    h = h.replace(/^(\d+)\.\s+(.+)$/gm, '<h3 class="batch-h3">$1. $2</h3>');
    h = h.replace(/^-\s+(.+)$/gm, '<li>$1</li>');
    h = h.replace(/((?:<li>.*<\/li>\n?)+)/g, '<ul>$1</ul>');
    const ps = h.split(/\n{2,}/).filter(Boolean);
    els.batchReport.innerHTML = ps.map(p => p.startsWith('<h3') || p.startsWith('<ul') ? p : '<p>' + p.replace(/\n/g, '<br>') + '</p>').join('');
    els.addBasketBtn.classList.add('hidden');
}
function fmt(n) { return n >= 10000 ? (n / 10000).toFixed(1) + 'w' : String(n); }
function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function hashText(str) { let h = 0; for (let i = 0; i < str.length; i++) {
    h = ((h << 5) - h) + str.charCodeAt(i);
    h |= 0;
} return Math.abs(h).toString(16); }
function handleCopy() { const t = st.isBatch ? st.batchText : JSON.stringify(st.finalResult, null, 2); if (!t)
    return; navigator.clipboard.writeText(t).then(() => { els.copyBtn.textContent = 'ok'; setTimeout(() => els.copyBtn.textContent = 'copy', 2000); }); }
function handleNew() { finishStreaming(true); setUIState('idle'); els.resultArea.classList.add('hidden'); els.errorArea.classList.add('hidden'); showManualMode(); }
function finishStreaming(e) { if (st.bgPort) {
    try {
        st.bgPort.disconnect();
    }
    catch { }
    st.bgPort = null;
} st.isStreaming = false; st.isBatch = false; if (!e) {
    setUIState('done');
    updateQuota();
} }
function setUIState(s) { els.loadingArea.classList.add('hidden'); els.resultArea.classList.add('hidden'); els.errorArea.classList.add('hidden'); switch (s) {
    case 'loading':
        els.loadingArea.classList.remove('hidden');
        break;
    case 'streaming':
    case 'done':
        els.resultArea.classList.remove('hidden');
        els.copyBtn.disabled = s !== 'done';
        els.newBtn.classList.toggle('hidden', s !== 'done');
        break;
} }
function showError(m) { els.errorMessage.classList.remove('success'); els.errorArea.classList.remove('hidden'); els.errorMessage.textContent = m; }
function showStatus(m, kind = 'success') { els.errorMessage.classList.toggle('success', kind === 'success'); els.errorArea.classList.remove('hidden'); els.errorMessage.textContent = m; }
function showMissingApiKey() { updateApiKeyNotice(); showError('请先设置 API Key：点击上方“去设置”，在设置页填写 DeepSeek API Key 后再分析。'); }
export {};
