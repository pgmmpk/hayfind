import { words } from './words.js';

const esc = s => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);

export function matches(folded, clauses) {
    const hit = new Set(), clausesHit = new Set();
    clauses.forEach((c, ci) => {
        if (c.not) return;
        const n = c.terms.length;
        const same = (w, t, j) => c.prefix && j === n - 1 ? w.startsWith(t) : w === t;
        for (let i = 0; i + n <= folded.length; i++) {
            if (!c.terms.every((t, j) => same(folded[i + j], t, j))) continue;
            for (let j = 0; j < n; j++) hit.add(i + j);
            clausesHit.add(ci);
        }
    });
    return { hit, clausesHit: clausesHit.size };
}

function render(text, spans, hit, from, to) {
    const attached = (i, edge) => text.slice(spans[i - 1][1], spans[i][0]).match(edge)[0].length; // «[ before a word, ».] after
    let html = from > 0 ? '… ' : esc(text.slice(0, spans[0][0])), at = spans[from][0] - (from > 0 ? attached(from, /\S*$/) : 0);
    for (let i = from; i < to; i++) {
        const [s, e] = spans[i], word = esc(text.slice(s, e));
        html += esc(text.slice(at, s)) + (hit.has(i) ? `<mark>${word}</mark>` : word);
        at = e;
    }
    return to < spans.length ? html + esc(text.slice(at, at + attached(to, /^\S*/))) + ' …' : html + esc(text.slice(at));
}

export function highlight(text, clauses, lang) {
    const { spans, folded } = words(text, lang);
    return spans.length ? render(text, spans, matches(folded, clauses).hit, 0, spans.length) : esc(text);
}

export function snippet(text, clauses, lang, { size = 30 } = {}) {
    const { spans, folded } = words(text, lang);
    if (!spans.length) return { html: esc(text.slice(0, 200)), score: 0 };
    const { hit } = matches(folded, clauses);
    const lead = Math.floor(size / 4);
    let best = 0, bestScore = -1;
    for (const from of hit.size ? [...hit].map(i => Math.max(0, i - lead)) : [0]) {
        const to = from + size;
        const score = matches(folded.slice(from, to), clauses).clausesHit * 1000 + [...hit].filter(i => i >= from && i < to).length;
        if (score > bestScore) [best, bestScore] = [from, score];
    }
    return { html: render(text, spans, hit, best, Math.min(spans.length, best + size)), score: bestScore };
}
