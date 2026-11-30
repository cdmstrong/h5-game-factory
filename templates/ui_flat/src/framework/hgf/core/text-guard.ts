/**
 * 文本过滤：命名「拒」与内容「掩码」两个入口。
 *
 * 与 gf-factory 的差异：JS 有 `String.prototype.normalize('NFKC')`，
 * 所以全角→半角、繁简同形这一步可以少写大量代码。
 *
 * 但「同形字」（西里尔 а 冒充拉丁 a 之类）仍需自建映射表。
 */

export type GuardAction = 'reject' | 'mask';

export type GuardResult = {
    ok: boolean;
    /** 处理后的文本：reject 模式下与输入相同 */
    text: string;
    /** 命中的词 */
    hits: readonly string[];
    /** 拒绝的原因，仅 reject 模式 */
    reason?: string;
};

export type GuardOptions = {
    /** 词库，越小越准；工厂默认给一小份演示词 */
    words?: readonly string[];
    /** 名字长度限制 */
    minLength?: number;
    maxLength?: number;
};

/**
 * 同形字归一：把常见"看起来一样"的字符映射回拉丁字母。
 * 只处理会绕过词库的高频字符。
 */
const HOMOGLYPHS: Readonly<Record<string, string>> = {
    // 西里尔
    а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', х: 'x', у: 'y', к: 'k', м: 'm', т: 't',
    А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', О: 'O', Р: 'P', С: 'C', Т: 'T', Х: 'X',
    // 希腊
    ο: 'o', α: 'a', ι: 'i', ν: 'v', κ: 'k', ρ: 'p',
};

const DEFAULT_WORDS: readonly string[] = ['外挂', '代练', '赌博', '色情', '傻逼', 'fuck', 'shit'];

export class TextGuard {
    private readonly words: readonly string[];
    private readonly minLength: number;
    private readonly maxLength: number;

    constructor(options: GuardOptions = {}) {
        this.words = (options.words ?? DEFAULT_WORDS).map((w) => normalize(w)).filter(Boolean);
        this.minLength = options.minLength ?? 2;
        this.maxLength = options.maxLength ?? 12;
    }

    /**
     * 命名入口：命中即拒绝。
     */
    checkName(raw: string): GuardResult {
        const trimmed = raw.trim();
        if (trimmed.length < this.minLength) {
            return { ok: false, text: trimmed, hits: [], reason: `至少 ${this.minLength} 个字符` };
        }
        if (trimmed.length > this.maxLength) {
            return { ok: false, text: trimmed, hits: [], reason: `最多 ${this.maxLength} 个字符` };
        }
        const hits = this.scan(trimmed);
        if (hits.length > 0) {
            return { ok: false, text: trimmed, hits, reason: '名称包含不合适的词' };
        }
        return { ok: true, text: trimmed, hits: [] };
    }

    /**
     * 内容入口：命中即掩码，不拒绝。
     * 用于玩家可见的留言、招牌语等。
     */
    mask(raw: string): GuardResult {
        const hits = this.scan(raw);
        if (hits.length === 0) return { ok: true, text: raw, hits: [] };

        let text = raw;
        for (const hit of hits) {
            // 保留首字符，其余替换，便于玩家知道哪里有问题
            const pattern = new RegExp(escapeRegExp(hit), 'gi');
            text = text.replace(pattern, (match) => match[0] + '*'.repeat(Math.max(1, match.length - 1)));
        }
        return { ok: true, text, hits };
    }

    /** 只扫描不处理 */
    scan(raw: string): string[] {
        const normalized = normalize(raw);
        return this.words.filter((word) => normalized.includes(word));
    }
}

/**
 * 归一化：NFKC（全角→半角）+ 去零宽字符 + 同形字映射 + 小写。
 *
 * 顺序很重要：先 NFKC 再映射同形字，否则全角西里尔字不会命中。
 */
export function normalize(raw: string): string {
    let out = raw.normalize('NFKC');
    // 去掉零宽与方向控制符
    out = out.replace(/[​-‏‪-‮⁠-⁯﻿]/g, '');
    // 同形字
    out = out.replace(/[\s\S]/g, (ch) => HOMOGLYPHS[ch] ?? ch);
    return out.toLowerCase();
}

function escapeRegExp(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
