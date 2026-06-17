// ============================================================
//  src/shared/scoring.ts — V2.1 置信度 + 自适应权重
// ============================================================
const WEIGHTS = {
    likes: 0.5,
    collects: 0.35,
    comments: 0.15
};
export function calculateViralScore(likes, collects, comments) {
    const hasLikes = likes > 0;
    const hasCollects = collects > 0;
    const hasComments = comments > 0;
    // 只有点赞 → 收藏和评论权重重分配到点赞
    if (!hasCollects && !hasComments) {
        const adjusted = likes * WEIGHTS.likes + likes * 0.5 * WEIGHTS.collects + likes * 0.3 * WEIGHTS.comments;
        return { score: Math.round(adjusted * 10) / 10, confidence: 'low', hasLikes, hasCollects, hasComments };
    }
    // 有点赞+收藏，缺评论 → 评论权重归入收藏
    if (hasCollects && !hasComments) {
        const adjusted = likes * WEIGHTS.likes + collects * (WEIGHTS.collects + WEIGHTS.comments);
        return { score: Math.round(adjusted * 10) / 10, confidence: 'medium', hasLikes, hasCollects, hasComments };
    }
    // 数据完整 → 高置信度
    const raw = likes * WEIGHTS.likes + collects * WEIGHTS.collects + comments * WEIGHTS.comments;
    return { score: Math.round(raw * 10) / 10, confidence: 'high', hasLikes, hasCollects, hasComments };
}
export function validateNote(note) {
    if (!note.title || note.title.trim().length < 2)
        return false;
    if (!note.url || (!note.url.includes('xiaohongshu.com') && !note.url.startsWith('/')))
        return false;
    if ((note.likes ?? -1) < 0)
        return false;
    return true;
}
export function sortByScore(items) {
    return [...items].sort((a, b) => b.viralScore.score - a.viralScore.score);
}
