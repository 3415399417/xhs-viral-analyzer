"use strict";
(() => {
  // src/content/extractor.ts
  function extractXhsContent() {
    const url = location.href;
    let title = "";
    let content = "";
    const titleSelectors = [
      "#detail-title",
      // 笔记标题
      ".title",
      // 通用
      '[class*="title"]',
      // class 含 title
      "h1"
      // 备选
    ];
    for (const sel of titleSelectors) {
      const el = document.querySelector(sel);
      if (el?.textContent?.trim()) {
        title = el.textContent.trim();
        break;
      }
    }
    const contentSelectors = [
      ".note-text",
      // 笔记正文
      "#detail-desc",
      // 详情描述
      ".desc",
      // 描述
      '[class*="note"]',
      // class 含 note
      '[class*="content"]'
      // class 含 content
    ];
    for (const sel of contentSelectors) {
      const el = document.querySelector(sel);
      if (el && (el.textContent?.length ?? 0) > 30) {
        content = el.textContent.trim();
        break;
      }
    }
    if (!content || content.length < 30) {
      const blocks = document.querySelectorAll("div, section, article, p");
      const candidates = [];
      const noiseWords = ["nav", "menu", "sidebar", "footer", "header", "comment", "recommend", "related", "share", "ad"];
      for (const el of blocks) {
        const text = el.textContent?.trim() || "";
        if (text.length < 50 || text.length > 8e3) continue;
        const tag = el.tagName.toLowerCase();
        const cls = (el.className || "").toString().toLowerCase();
        if (noiseWords.some((w) => cls.includes(w))) continue;
        if (["nav", "footer", "header", "aside"].includes(tag)) continue;
        const links = el.querySelectorAll("a");
        const linkLen = Array.from(links).reduce((s, a) => s + (a.textContent?.length || 0), 0);
        const linkDensity = text.length > 0 ? linkLen / text.length : 1;
        if (linkDensity > 0.4) continue;
        const score = Math.log10(text.length) * (1 - linkDensity);
        candidates.push({ el, text, score });
      }
      if (candidates.length > 0) {
        candidates.sort((a, b) => b.score - a.score);
        content = candidates[0].text;
      }
    }
    if (!content || content.length < 20) {
      const clone = document.body.cloneNode(true);
      const noiseSelectors = 'script,style,noscript,iframe,svg,nav,footer,header,.nav,.sidebar,.footer,.header,.comment,.ad,[class*="ad-"]';
      clone.querySelectorAll(noiseSelectors).forEach((el) => el.remove());
      content = clone.textContent?.trim() || "";
    }
    content = content.replace(/[\t ]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, 5e3);
    if (!title) {
      const firstLine = content.split("\n")[0];
      title = firstLine.slice(0, 80) || "\u672A\u8BC6\u522B\u6807\u9898";
    }
    const isImageNote = content.length < 50;
    return { title, content: isImageNote ? "" : content, url, imageNote: isImageNote };
  }

  // src/shared/scoring.ts
  var WEIGHTS = {
    likes: 0.5,
    collects: 0.35,
    comments: 0.15
  };
  function calculateViralScore(likes, collects, comments) {
    const hasLikes = likes > 0;
    const hasCollects = collects > 0;
    const hasComments = comments > 0;
    if (!hasCollects && !hasComments) {
      const adjusted = likes * WEIGHTS.likes + likes * 0.5 * WEIGHTS.collects + likes * 0.3 * WEIGHTS.comments;
      return { score: Math.round(adjusted * 10) / 10, confidence: "low", hasLikes, hasCollects, hasComments };
    }
    if (hasCollects && !hasComments) {
      const adjusted = likes * WEIGHTS.likes + collects * (WEIGHTS.collects + WEIGHTS.comments);
      return { score: Math.round(adjusted * 10) / 10, confidence: "medium", hasLikes, hasCollects, hasComments };
    }
    const raw = likes * WEIGHTS.likes + collects * WEIGHTS.collects + comments * WEIGHTS.comments;
    return { score: Math.round(raw * 10) / 10, confidence: "high", hasLikes, hasCollects, hasComments };
  }
  function validateNote(note) {
    if (!note.title || note.title.trim().length < 2) return false;
    if (!note.url || !note.url.includes("xiaohongshu.com") && !note.url.startsWith("/")) return false;
    if ((note.likes ?? -1) < 0) return false;
    return true;
  }
  function sortByScore(items) {
    return [...items].sort((a, b) => b.viralScore.score - a.viralScore.score);
  }

  // src/content/searchScraper.ts
  function scrapeSearchPage() {
    const notes = [];
    const seen = /* @__PURE__ */ new Set();
    const noteLinks = findNoteLinks();
    console.log("[XHS] S1 \u627E\u5230\u94FE\u63A5:", noteLinks.length);
    const cards = /* @__PURE__ */ new Set();
    for (const link of noteLinks) {
      const card = findCardContainer(link);
      if (card) cards.add(card);
      else cards.add(link);
    }
    let cardArr = Array.from(cards);
    console.log("[XHS] \u5361\u7247\u6570:", cardArr.length);
    if (cardArr.length < 2) {
      const genericCards = document.querySelectorAll(
        'section, [class*="card"], [class*="item"], li, div[class*="note"]'
      );
      cardArr = Array.from(genericCards).filter((c) => {
        const link = c.querySelector('a[href*="/explore/"], a[href*="/discovery/"]');
        return link && c.textContent && c.textContent.trim().length > 10;
      });
      console.log("[XHS] S2 \u901A\u7528\u5361\u7247:", cardArr.length);
    }
    if (cardArr.length < 2) {
      const blocks = document.querySelectorAll("div, section, li");
      cardArr = Array.from(blocks).filter((b) => {
        const a = b.querySelector('a[href*="xiaohongshu.com/explore"], a[href*="xiaohongshu.com/discovery"]');
        return a && (b.textContent?.length || 0) > 30;
      });
      console.log("[XHS] S3 \u5168\u5C40\u626B\u63CF:", cardArr.length);
    }
    let pos = 0;
    for (const card of cardArr) {
      if (notes.length >= 20) break;
      const title = extractTitle(card);
      const url = extractUrl(card);
      if (!title || !url || seen.has(url)) continue;
      seen.add(url);
      const likes = extractNumberLike(card);
      const collects = extractNumberCollect(card);
      const comments = extractNumberComment(card);
      const raw = {
        title,
        url: normalizeUrl(url),
        author: extractAuthor(card),
        likes,
        collects,
        comments,
        id: hashUrl(url),
        position: pos
      };
      if (!validateNote(raw)) continue;
      const note = raw;
      notes.push({
        ...note,
        viralScore: calculateViralScore(likes, collects, comments)
      });
      pos++;
    }
    console.log("[XHS] \u6700\u7EC8\u63D0\u53D6\u7B14\u8BB0:", notes.length);
    return notes;
  }
  function findNoteLinks() {
    const selectors = [
      'a[href*="/explore/"]',
      'a[href*="/discovery/item/"]',
      'a[href*="xiaohongshu.com/explore"]',
      'a[href*="xiaohongshu.com/discovery"]',
      'a[href*="xhslink.com"]'
    ];
    for (const sel of selectors) {
      const found = document.querySelectorAll(sel);
      if (found.length >= 2) return Array.from(found);
    }
    return Array.from(document.querySelectorAll('a[href*="/explore/"], a[href*="/discovery/"]'));
  }
  function findCardContainer(link) {
    let el = link;
    for (let i = 0; i < 6; i++) {
      if (!el) break;
      const cls = (el.className || "").toString();
      if (cls && (cls.includes("card") || cls.includes("item") || cls.includes("note") || el.tagName === "SECTION" || el.tagName === "LI")) {
        return el;
      }
      el = el.parentElement;
    }
    return el;
  }
  function extractTitle(card) {
    const texts = [];
    card.querySelectorAll("span, a, p, div").forEach((el) => {
      const t = el.textContent?.trim();
      if (t && t.length > 3 && t.length < 100 && !t.startsWith("<")) texts.push(t);
    });
    texts.sort((a, b) => b.length - a.length);
    const valid = texts.find((t) => /[\u4e00-\u9fff\w]{3,}/.test(t));
    return valid?.slice(0, 80) || (card.textContent?.trim().slice(0, 80) || "");
  }
  function extractUrl(card) {
    const link = card.tagName === "A" ? card : card.querySelector('a[href*="/explore/"], a[href*="/discovery/"]');
    return link?.href || "";
  }
  function extractAuthor(card) {
    const el = card.querySelector('[class*="author"], [class*="name"], .author');
    return el?.textContent?.trim() || "\u672A\u77E5";
  }
  function extractNumberLike(card) {
    return extractNum(card, ["\u8D5E", "like", "\u2764", "\u{1F44D}"]);
  }
  function extractNumberCollect(card) {
    return extractNum(card, ["\u6536\u85CF", "collect", "star", "\u2B50", "\u{1F4CC}"]);
  }
  function extractNumberComment(card) {
    return extractNum(card, ["\u8BC4\u8BBA", "comment", "\u{1F4AC}"]);
  }
  function extractNum(card, keywords) {
    for (const kw of keywords) {
      const el = card.querySelector(`[class*="${kw}"], [class*="${kw.toUpperCase()}"], [class*="${kw.toLowerCase()}"]`);
      if (el) {
        const m = el.textContent?.match(/([\d.]+)\s*(万|w)?/);
        if (m) return toNum(m[1], m[2]);
      }
    }
    const text = card.textContent || "";
    for (const kw of keywords) {
      const re = new RegExp(`([\\d.]+)\\s*(\u4E07|w)?\\s*${kw}`, "i");
      const m = text.match(re);
      if (m) return toNum(m[1], m[2]);
    }
    const nums = text.match(/([\d.]+)\s*(万|w)?/g);
    if (nums) {
      for (const n of nums) {
        const m = n.match(/([\d.]+)\s*(万|w)?/);
        if (m) {
          const val = toNum(m[1], m[2]);
          if (val >= 10) return val;
        }
      }
    }
    return 0;
  }
  function toNum(n, unit) {
    const v = parseFloat(n);
    return unit ? Math.round(v * 1e4) : Math.round(v);
  }
  function normalizeUrl(url) {
    if (url.startsWith("/")) url = "https://www.xiaohongshu.com" + url;
    return url.split("?")[0];
  }
  function hashUrl(url) {
    let h = 0;
    for (let i = 0; i < url.length; i++) {
      h = (h << 5) - h + url.charCodeAt(i);
      h |= 0;
    }
    return Math.abs(h).toString(16);
  }

  // src/content/index.ts
  if (!window.__XHS_VIRAL_CONTENT_LOADED__) {
    window.__XHS_VIRAL_CONTENT_LOADED__ = true;
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message.type === "EXTRACT_XHS_CONTENT") {
        sendResponse(extractXhsContent());
      }
      if (message.type === "SCRAPE_SEARCH_PAGE") {
        const notes = scrapeSearchPage();
        sendResponse({ notes: sortByScore(notes) });
      }
    });
  }
})();
