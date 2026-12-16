import { words } from './words.js';

const MIN_PREFIX = 2; // one letter would read every shard starting with it
const IDEOGRAPH = /^\p{sc=Han}$/u; // a whole word already

export function parse(query, lang, { prefixLast = false } = {}) {
    const clauses = [];
    for (const [, minus, quoted, word] of query.matchAll(/(-?)(?:"([^"]*)"?|(\S+))/g)) {
        const text = quoted ?? word;
        const terms = words(text, lang).folded.filter(Boolean);
        if (terms.length) clauses.push({
            terms, phrase: quoted !== undefined || terms.length > 1, prefix: text.trimEnd().endsWith('*'), not: minus === '-',
        });
    }
    const last = clauses.at(-1), lastTerm = last?.terms.at(-1);
    const typing = prefixLast && last && !last.not && !/["\s]$/.test(query) && !IDEOGRAPH.test(lastTerm);
    if (typing && lastTerm.length >= MIN_PREFIX) last.prefix = true;
    else if (typing && last.terms.length > 1) last.terms.pop(); // "отче н": wait for more letters
    else if (typing && clauses.length > 1) clauses.pop(); // вячеслава ч
    return clauses;
}
