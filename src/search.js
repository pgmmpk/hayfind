import { parse } from './query.js';
import { snippet, highlight } from './snippet.js';
import { fileOf } from './build.js';

const LANGS = { basic: () => import('./lang/basic.js'), cu: () => import('./lang/cu.js'), mixed: () => import('./lang/mixed.js') };
const undelta = ds => { let x = 0; return ds.map(d => x += d); };

export async function open(base, { lang, load } = {}) {
    load ??= async path => {
        const r = await fetch(new URL(path, base));
        if (!r.ok) throw new Error(`${path}: ${r.status}`);
        return r.json();
    };
    const files = new Map();
    const get = path => {
        if (!files.has(path)) files.set(path, load(path).catch(e => { files.delete(path); throw e; }));
        return files.get(path);
    };
    const meta = await get('meta.json');
    lang ??= (await LANGS[meta.lang]()).default;

    const shardOf = term => meta.keys.reduce((best, k) => k.length > best.length && term.startsWith(k) ? k : best, '');
    const idf = df => Math.log(1 + (meta.count - df + 0.5) / (df + 0.5));

    const postingsCache = new Map();
    async function postings(term) {
        if (postingsCache.has(term)) return postingsCache.get(term);
        const key = shardOf(term), raw = key && (await get(`t/${fileOf(key)}.json`))[term];
        const p = raw ? { term, key, ids: undelta(raw[0]), weights: raw[1] } : null;
        if (p) p.index = new Map(p.ids.map((id, i) => [id, i]));
        postingsCache.set(term, p);
        return p;
    }
    async function expand(prefix) {
        const keys = meta.keys.filter(k => k.startsWith(prefix) || prefix.startsWith(k));
        const terms = (await Promise.all(keys.map(k => get(`t/${fileOf(k)}.json`))))
            .flatMap(Object.keys).filter(t => t.startsWith(prefix));
        return (await Promise.all(terms.map(postings))).filter(Boolean);
    }
    const positions = async (p, id) => undelta((await get(`p/${fileOf(p.key)}.json`))[p.term][p.index.get(id)]);

    async function matching(clause) {
        const isPrefix = i => clause.prefix && i === clause.terms.length - 1;
        const alternatives = await Promise.all(clause.terms.map(async (t, i) =>
            isPrefix(i) ? expand(t) : [await postings(t)].filter(Boolean)));
        if (alternatives.some(a => !a.length)) return new Map();
        const scoresPerTerm = alternatives.map(ps => {
            const best = new Map();
            for (const p of ps) {
                const f = idf(p.ids.length);
                p.ids.forEach((id, i) => best.set(id, Math.max(best.get(id) ?? 0, f * p.weights[i] / 100)));
            }
            return best;
        });
        const [rarest, ...rest] = [...scoresPerTerm].sort((a, b) => a.size - b.size);
        const scores = new Map();
        for (const id of rarest.keys()) if (rest.every(m => m.has(id))) scores.set(id, scoresPerTerm.reduce((a, m) => a + m.get(id), 0));
        if (!clause.phrase || clause.terms.length < 2) return scores;
        for (const id of [...scores.keys()]) {
            const sets = await Promise.all(alternatives.map(async ps =>
                new Set((await Promise.all(ps.filter(p => p.index.has(id)).map(p => positions(p, id)))).flat())));
            if (![...sets[0]].some(start => sets.every((s, j) => s.has(start + j)))) scores.delete(id);
        }
        return scores;
    }

    async function doc(id) {
        const n = meta.chunks.findLastIndex(start => start <= id);
        return (await get(`d/${n}.json`))[id - meta.chunks[n]];
    }

    const groupOf = id => meta.groups?.find(g => id >= g.from && id < g.to)?.name;

    async function search(query, { limit = 10, offset = 0, prefixLast = false, snippetSize = 30, snippetFields, groups, prefer = [] } = {}) {
        const clauses = parse(query, lang, { prefixLast });
        const wanted = clauses.filter(c => !c.not), unwanted = clauses.filter(c => c.not);
        if (!wanted.length) return { total: 0, hits: [], clauses, counts: {} };
        const [first, ...others] = await Promise.all(wanted.map(matching));
        const excluded = await Promise.all(unwanted.map(matching));
        const matched = [...first]
            .filter(([id]) => others.every(m => m.has(id)) && !excluded.some(m => m.has(id)))
            .map(([id, s]) => [id, others.reduce((a, m) => a + m.get(id), s), groupOf(id)]);
        const counts = {};
        for (const [, , g] of matched) counts[g] = (counts[g] ?? 0) + 1;
        const rank = g => { const i = prefer.indexOf(g); return i < 0 ? prefer.length : i; };
        const ranked = matched.filter(([, , g]) => !groups || groups.includes(g))
            .sort((a, b) => rank(a[2]) - rank(b[2]) || b[1] - a[1] || a[0] - b[0]);
        const fields = meta.fields.filter(f => !snippetFields || snippetFields.includes(f.name));
        const hits = await Promise.all(ranked.slice(offset, offset + limit).map(async ([id, score, group]) => {
            const d = await doc(id);
            const best = fields.map(f => ({ field: f.name, ...snippet(String(d[f.name] ?? ''), clauses, lang, { size: snippetSize }) }))
                .reduce((a, b) => b.score > a.score ? b : a);
            return { id, score, group, doc: d, snippet: best.html, field: best.field };
        }));
        return { total: ranked.length, hits, clauses, counts };
    }

    return { meta, lang, search, doc, parse: q => parse(q, lang), highlight: (text, clauses) => highlight(text, clauses, lang) };
}
