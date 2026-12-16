import { words } from './words.js';

export const FIELD_GAP = 100; // keeps phrases from crossing fields
const K1 = 1.2, B = 0.75;

export const parseFields = spec => spec.split(',').map(f => {
    const [name, weight] = f.split(':');
    return { name, weight: weight ? +weight : 1 };
});

export const fileOf = key => [...key].map(c => c.codePointAt(0).toString(16)).join('-');
const prefixOf = (term, len) => [...term].slice(0, len).join('');
const lengthOf = term => [...term].length;
const deltas = xs => xs.map((x, i) => i ? x - xs[i - 1] : x);

export function build(records, { lang, fields, group, store, shardBytes = 64_000, docBytes = 16_000 }) {
    let docs = [...records];
    const groups = group ? [...Map.groupBy(docs, group)].map(([name, members]) => ({ name, members })) : [];
    if (group) docs = groups.flatMap(g => g.members); // each group is one range of ids: filtering is a range check
    const docLengths = [], occurrences = new Map(); // term → Map(doc → {tf, positions})
    docs.forEach((record, doc) => {
        let position = 0, docLength = 0;
        for (const { name, weight } of fields) {
            const { spans, folded } = words(String(record[name] ?? ''), lang);
            folded.forEach((term, i) => {
                if (!term) return;
                if (!occurrences.has(term)) occurrences.set(term, new Map());
                const byDoc = occurrences.get(term);
                if (!byDoc.has(doc)) byDoc.set(doc, { tf: 0, positions: [] });
                const o = byDoc.get(doc);
                o.tf += weight;
                o.positions.push(position + i);
            });
            position += spans.length + FIELD_GAP;
            docLength += weight * spans.length;
        }
        docLengths.push(docLength);
    });
    const avgLength = docLengths.reduce((a, b) => a + b, 0) / (docs.length || 1);
    const bm25 = (tf, doc) => Math.round(100 * tf * (K1 + 1) / (tf + K1 * (1 - B + B * docLengths[doc] / avgLength)));

    const postings = new Map(), positions = new Map();
    for (const [term, byDoc] of occurrences) {
        const ids = [...byDoc.keys()];
        postings.set(term, [deltas(ids), ids.map(id => bm25(byDoc.get(id).tf, id))]);
        positions.set(term, ids.map(id => deltas(byDoc.get(id).positions)));
    }

    const files = {}, keys = [];
    const json = (terms, table) => JSON.stringify(Object.fromEntries(terms.map(t => [t, table.get(t)])));
    const shard = (terms, len) => {
        const byKey = Map.groupBy(terms, t => prefixOf(t, len));
        for (let [key, group] of byKey) {
            const longer = group.filter(t => lengthOf(t) > len);
            if (json(group, postings).length > shardBytes && longer.length) {
                shard(longer, len + 1);
                group = group.filter(t => lengthOf(t) <= len);
                if (!group.length) continue;
            }
            keys.push(key);
            files[`t/${fileOf(key)}.json`] = json(group, postings);
            files[`p/${fileOf(key)}.json`] = json(group, positions);
        }
    };
    shard([...occurrences.keys()].sort(), 2);

    const chunks = [];
    let chunk = [], chunkSize = 0;
    const flush = () => { files[`d/${chunks.length - 1}.json`] = `[${chunk.join(',')}]`; };
    const stored = store ? doc => Object.fromEntries(store.filter(f => f in doc).map(f => [f, doc[f]])) : doc => doc;
    docs.forEach((doc, id) => {
        const text = JSON.stringify(stored(doc));
        if (!chunks.length || chunkSize + text.length > docBytes) {
            if (chunks.length) flush();
            chunks.push(id); chunk = []; chunkSize = 0;
        }
        chunk.push(text); chunkSize += text.length;
    });
    if (chunks.length) flush();

    let from = 0;
    const ranges = groups.map(({ name, members }) => ({ name, from, to: from += members.length }));
    files['meta.json'] = JSON.stringify({ hayfind: 1, lang: lang.name, fields, count: docs.length, keys: keys.sort(), chunks, groups: ranges });
    return files;
}
