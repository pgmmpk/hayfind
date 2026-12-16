export const tokenizer = pattern => text => [...text.matchAll(pattern)].map(m => [m.index, m.index + m[0].length]);

export function words(text, lang) {
    const spans = lang.tokenize(text);
    return { spans, folded: spans.map(([s, e]) => lang.fold(text.slice(s, e))) };
}
