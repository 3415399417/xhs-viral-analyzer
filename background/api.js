// ============================================================
//  src/background/api.ts
//  DeepSeek API 流式调用 + 爆款分析 Prompt
// ============================================================
export const REQUEST_TIMEOUT_MS = 45000;
export const MAX_RETRIES = 1;
const SINGLE_INPUT_LIMIT = 4000;
export const MODEL_CONFIG = {
    default: {
        model: 'deepseek-chat',
        api: 'https://api.deepseek.com/v1/chat/completions'
    }
};
const OCR_SPACE_API = 'https://api.ocr.space/parse/image';
function getConfig() {
    return MODEL_CONFIG.default;
}
// ---- 系统 Prompt (爆款分析专用) ----
const SYSTEM_PROMPT = `你是小红书爆款内容分析器。

必须严格输出 JSON，不允许任何解释文字、Markdown 标记、或额外说明。
只能分析用户提供的笔记文本。不要编造输入中没有的案例、数字、行业、标题或评论数据。
如果某个字段在样本中没有证据，请写“样本未提供”或基于文本作谨慎判断。

JSON 结构必须完全一致：

{
  "type": "逆袭型/教程型/工具型/情绪型/对比型/其他",
  "structure": {
    "hook": "开头钩子（前3秒怎么抓住人）",
    "pain": "痛点描述（用户为什么在意）",
    "method": "方法/解决方案",
    "proof": "证明（数据/案例/截图）",
    "result": "结果/收益"
  },
  "viralTriggers": ["选2-4个：时间压缩,身份反差,工具赋能,高收益,可复制性,情绪共鸣,认知颠覆,社交货币,稀缺性"],
  "scores": {
    "hook": 0-100,
    "emotion": 0-100,
    "structure": 0-100,
    "replicability": 0-100,
    "total": 0-100
  },
  "replication": {
    "recommendation": "推荐/谨慎推荐/不推荐",
    "difficulty": "低/中/高",
    "whyWorthCopying": ["1-3条值得复刻的理由，必须基于原文"],
    "risks": ["1-3条不建议照搬或需要规避的点"],
    "bestFor": ["适合复刻的人群或账号类型"],
    "howToCopy": "一句话说明应该复刻结构、角度、证据链还是表达方式"
  },
  "template": {
    "titleFormula": "标题公式，用 [变量] 表示可替换部分",
    "variables": ["可替换变量，例如人群/场景/痛点/结果"],
    "exampleTitles": ["给2-3个不同角度的标题示例"],
    "openingTemplate": "正文开头模板，30-60字",
    "bodyOutline": "重构后的正文骨架，分步骤写清楚，不超过120字",
    "notes": ["改写时必须注意的点"]
  }
}

评分标准：
- hook (0-100): 标题是否有冲突/结果/数字/悬念
- emotion (0-100): 内容是否引发焦虑/共鸣/羡慕/好奇
- structure (0-100): 结构是否完整 (hook→铺垫→方法→收获)
- replicability (0-100): 普通人看完能不能照做
- total: 前四项平均值，不是简单的平均数，要有判断
- replication: 必须明确告诉用户值不值得复刻。不要只说优点，也要说不能照搬的风险。`;
// ---- 流式 AI 调用 ----
export async function callAI(text, apiKey, signal) {
    const config = getConfig();
    const clipped = text.slice(0, SINGLE_INPUT_LIMIT);
    const truncationNote = text.length > SINGLE_INPUT_LIMIT ? '\n\n注意：原文较长，以下只包含前半部分片段；请勿推断未提供内容。' : '';
    const response = await fetch(config.api, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
        body: JSON.stringify({
            model: config.model,
            messages: [
                { role: 'system', content: SYSTEM_PROMPT },
                { role: 'user', content: `分析以下小红书笔记内容。只能依据输入文本，不要编造互动数据或评论反馈。${truncationNote}\n\n标题：\n${clipped.slice(0, 300)}\n\n正文：\n${clipped}` }
            ],
            stream: true,
            temperature: 0.2,
            response_format: { type: 'json_object' },
            max_tokens: 1600
        }),
        signal
    });
    if (!response.ok) {
        const eText = await response.text();
        throw new Error(`API ${response.status}: ${eText.slice(0, 200)}`);
    }
    if (!response.body)
        throw new Error('无响应体');
    return response.body;
}
export async function* streamChunks(body) {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
        const { done, value } = await reader.read();
        if (done)
            break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
            const t = line.trim();
            if (!t || !t.startsWith('data: '))
                continue;
            const d = t.slice(6);
            if (d === '[DONE]')
                continue;
            try {
                const c = JSON.parse(d).choices?.[0]?.delta?.content;
                if (c)
                    yield c;
            }
            catch { /* skip malformed */ }
        }
    }
}
export function hashString(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
        hash = ((hash << 5) - hash) + str.charCodeAt(i);
        hash |= 0;
    }
    return Math.abs(hash).toString(16);
}
export async function callOcrSpace(imageDataUrl, apiKey) {
    if (!/^data:image\/(png|jpe?g|webp);base64,/i.test(imageDataUrl)) {
        throw new Error('仅支持 PNG/JPG/WebP 图片');
    }
    const form = new FormData();
    form.append('apikey', apiKey || 'helloworld');
    form.append('base64Image', imageDataUrl);
    form.append('language', 'chs');
    form.append('isOverlayRequired', 'false');
    form.append('scale', 'true');
    form.append('OCREngine', '2');
    const response = await fetch(OCR_SPACE_API, { method: 'POST', body: form });
    if (!response.ok) {
        const text = await response.text();
        throw new Error(`OCR ${response.status}: ${text.slice(0, 200)}`);
    }
    const data = await response.json();
    if (data.IsErroredOnProcessing) {
        const msg = Array.isArray(data.ErrorMessage) ? data.ErrorMessage.join('; ') : data.ErrorMessage;
        throw new Error(msg || 'OCR 识别失败');
    }
    const text = (data.ParsedResults || []).map(r => r.ParsedText || '').join('\n').trim();
    if (!text)
        throw new Error('未识别到文字，请换一张更清晰的截图');
    return text;
}
export function parseAndValidate(raw) {
    let cleaned = raw.trim();
    if (cleaned.startsWith('```')) {
        cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    }
    try {
        return JSON.parse(cleaned);
    }
    catch {
        return { error: 'JSON解析失败', raw: cleaned.slice(0, 500) };
    }
}
// ---- V2 批量分析 Prompt ----
export function buildBatchPrompt(notes) {
    const noteLines = notes.map((n, i) => `${i + 1}. ${n.title} | 点赞${n.likes} | 收藏${n.collects}`).join('\n');
    return `你是一位严谨的小红书增长顾问。

以下只提供搜索结果中的标题和可见互动数，不提供正文、图片和评论。
只能基于这些字段总结标题层面的规律；不要编造正文内容、图片元素、评论反馈或真实转化效果。

分析以下${notes.length}篇高互动笔记的标题，总结：
1. 标题高频结构（举例）
2. 常见标题开头句式
3. 高转化情绪词 TOP5
4. 可能的内容类型分布（必须标注“基于标题推断”）
5. 可复用的标题模板（5个）
6. 可复用的标题开头模板（3个）
7. 基于以上规律，生成3个仿写标题（每个带角度标注，如"结果型""疑问型""教程型"）

笔记列表：
${noteLines}

输出纯文本，不要JSON，不要Markdown代码块。`;
}
// ---- V2 仿写 Prompt ----
export function buildRewritePrompt(title, noteType) {
    return `参考以下爆款标题风格，生成3个不同角度的仿写版本。

原标题：${title}
笔记类型：${noteType}

要求：
- 保留核心卖点
- 口语化、适合小红书
- 每个20字以内
- 每个标注角度（如"结果型""疑问型""教程型""对比型""清单型"）
- 直接输出，每行一个，格式：标题 | 角度`;
}
// ---- 批量 AI 调用 ----
export async function callBatchAI(notes, apiKey, signal) {
    const config = getConfig();
    const prompt = buildBatchPrompt(notes);
    const response = await fetch(config.api, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
        body: JSON.stringify({
            model: config.model,
            messages: [
                { role: 'system', content: prompt },
                { role: 'user', content: '请开始分析。' }
            ],
            stream: true,
            temperature: 0.3,
            max_tokens: 2048
        }),
        signal
    });
    if (!response.ok) {
        const eText = await response.text();
        throw new Error(`API ${response.status}: ${eText.slice(0, 200)}`);
    }
    if (!response.body)
        throw new Error('无响应体');
    return response.body;
}
// ---- V2.1 分析篮 Prompt (有正文) ----
export function buildBasketPrompt(items) {
    const notes = items.map((n, i) => `笔记${i + 1}\n标题：${n.title}\n正文：${n.content.slice(0, 1600)}`).join('\n\n---\n\n');
    return `你是一位严谨的小红书爆款样本分析师。

任务：分析以下${items.length}篇高互动笔记的传播共性，并给出可复用建议。

硬性规则：
- 先忠实识别样本主题，再提炼传播逻辑。
- 所有案例、标题、原句、情绪词、话题词都必须来自输入笔记；不能编造外部案例。
- 如果输入没有数据、图片、评论、互动量，就明确写“样本未提供”，不要猜。
- 可以总结跨领域方法，但必须先说明它来自样本中的哪个写法。
- 不要把样本迁移到无关行业，不要出现输入里没有的项目、收益数字或标题。
- 输出必须以“0. 样本事实核验”开头，不要开场白、客套话或确认指令。
- 仿写标题可以重组样本主题，但不要承诺输入中没有证明的结果，如“翻倍”“暴涨”“月入”等。

笔记：
${notes}

输出：

0. 样本事实核验
逐篇列出：主题、标题关键词、正文核心卖点、出现过的结构元素（如封面/标题/内容/话题/评论引导）。每篇最多4行。

1. 核心卖点分布
这${items.length}篇分别在卖什么？可选：信息差/认知升级/避坑/教程/资源/情绪/身份认同/运营方法。
按占比排序，并引用样本里的标题或原句。

2. 高频标题和开头结构
总结2-4种结构，每种必须附样本原句或标题片段。

3. 高传播内容组件
拆解封面/标题/正文/话题/结尾互动中真正出现的组件；没出现的写“样本未提供”。

4. 信任建立公式（2-3个）
每个公式用“样本写法 -> 为什么建立信任 -> 可复制方式”的格式。

5. 最强收藏触发点
具体到段落结构和写法，不要泛词。

6. 评论引爆点
只基于文本判断可能引发评论的点；不要假装已知真实评论。

7. 可复制套路（3条）
每条包含：套路名、样本依据、适用场景、注意事项。

附：3个仿写标题（带角度标注）
标题必须围绕输入样本的真实主题生成，不要跳到无关行业。
标题不要使用输入中没有证据支撑的夸张效果承诺。

禁止：泛泛而谈、只分析标题、堆砌情绪词、编造样本外案例`;
}
// ---- 分析篮 AI 调用 (有正文) ----
export async function callBasketAI(items, apiKey, signal) {
    const config = getConfig();
    const prompt = buildBasketPrompt(items);
    const response = await fetch(config.api, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
        body: JSON.stringify({
            model: config.model,
            messages: [
                { role: 'system', content: prompt },
                { role: 'user', content: '输出必须以“0. 样本事实核验”开头。请开始分析。' }
            ],
            stream: true, temperature: 0.15, max_tokens: 2600
        }),
        signal
    });
    if (!response.ok) {
        const t = await response.text();
        throw new Error(`API ${response.status}: ${t.slice(0, 200)}`);
    }
    if (!response.body)
        throw new Error('无响应体');
    return response.body;
}
