import { test, expect } from 'bun:test';
import { build, parseFields, open, basic, cu, mixed, snippet } from '../src/index.js';
import { numeral } from '../src/lang/cu.js';

const index = async (records, lang, opts = {}) => {
    const files = build(records, { lang, fields: parseFields('title:3,text'), ...opts });
    return open(null, { lang, load: async path => JSON.parse(files[path]) });
};

test('basic folding', () => {
    expect(basic.fold('Ёлка')).toBe('елка');
    expect(basic.fold('Église')).toBe('eglise');
    expect(basic.fold('Λόγος')).toBe('λογοσ');
    expect(basic.tokenize('上帝 is love').length).toBe(4); // each ideograph is a token
});

test('Church Slavonic folding', () => {
    const cases = {
        'гдⷭ҇и': 'господи', 'Гдⷭ҇и': 'господи', 'бцⷣе': 'богородице', 'дв҃о': 'дево', 'ѻ҆́ч҃а': 'отча',
        'ꙗ҆̀же': 'яже', 'ᲂу҆́бѡ': 'убо', 'і҆и҃съ': 'иисус', 'ѿ': 'от', 'і҆ерⷭ҇ли́ма': 'иерусалима',
        'ст҃ы́мъ': 'святым', 'тѵ́хѡнъ': 'тихон', 'є҆ѵⷢ҇лїе': 'евангелие', 'без̾и́мен': 'безымен',
        'поми́лꙋй': 'помилуи', 'сн҃а': 'сына', 'рн҃а': '151', 'в҃і': '12', '҂а҃': '1000',
    };
    for (const [w, f] of Object.entries(cases)) expect([w, cu.fold(w)]).toEqual([w, f]);
    expect(numeral('дв҃о')).toBe(null); // not a numeral: digits out of order
});

const docs = [
    { id: 'a', title: 'Morning', text: 'The quick brown fox jumps over the lazy dog.' },
    { id: 'b', title: 'Evening', text: 'A lazy afternoon: the dog sleeps, the fox is quick.' },
    { id: 'c', title: 'Fox', text: 'Foxes are quick. Quickly they run.' },
];

test('words, phrases, prefixes, exclusions', async () => {
    const ix = await index(docs, basic);
    const ids = async q => (await ix.search(q)).hits.map(h => h.doc.id);
    expect((await ids('quick fox')).sort()).toEqual(['a', 'b', 'c']); // c: Fox in the title
    expect(await ids('"quick brown fox"')).toEqual(['a']);
    expect(await ids('"fox quick"')).toEqual([]);
    expect((await ids('quick*')).sort()).toEqual(['a', 'b', 'c']);
    expect(await ids('quick -lazy')).toEqual(['c']);
    expect(await ids('fox')).toContain('c'); // the title
    expect((await ids('"the lazy d*"')).sort()).toEqual(['a']);
});

test('no phrase across fields', async () => {
    const ix = await index([{ title: 'quick', text: 'fox' }], basic);
    expect((await ix.search('"quick fox"')).total).toBe(0);
    expect((await ix.search('quick fox')).total).toBe(1);
});

test('snippets show the original text', async () => {
    const ix = await index([{ title: 'Ps 50', text: 'Поми́лꙋй мѧ̀, бж҃е, по вели́цѣй ми́лости твое́й.' }], cu);
    const { hits } = await ix.search('помилуй мя боже');
    expect(hits[0].snippet).toBe('<mark>Поми́лꙋй</mark> <mark>мѧ̀</mark>, <mark>бж҃е</mark>, по вели́цѣй ми́лости твое́й.');
});

test('a cut snippet keeps the punctuation attached to its edge words', () => {
    const text = 'one two three four five six seven [8] «Our Father», which art in heaven. And more words follow here today';
    expect(snippet(text, [{ terms: ['our'] }], basic, { size: 7 }).html).toBe('… [8] «<mark>Our</mark> Father», which art in heaven. …');
});

test('Chinese: a run of characters is a phrase', async () => {
    const ix = await index([{ text: '上帝是爱' }, { text: '爱上帝' }, { text: '帝上' }], basic);
    expect((await ix.search('上帝')).total).toBe(2);
    expect((await ix.search('帝上')).total).toBe(1);
    expect((await ix.search('上帝是', { prefixLast: true })).total).toBe(1);
});

test('small shards split and still find everything', async () => {
    const words = Array.from({ length: 400 }, (_, i) => 'ab' + i.toString(36));
    const recs = words.map((w, i) => ({ text: `${w} common ${i % 2 ? 'odd' : 'even'}` }));
    const files = build(recs, { lang: basic, fields: parseFields('text'), shardBytes: 500, docBytes: 300 });
    const ix = await open(null, { lang: basic, load: async p => JSON.parse(files[p]) });
    expect(ix.meta.keys.length).toBeGreaterThan(10);
    expect(ix.meta.chunks.length).toBeGreaterThan(10);
    for (const w of words) expect((await ix.search(w)).hits[0].doc.text.startsWith(w + ' ')).toBe(true);
    expect((await ix.search('ab*')).total).toBe(400);
    expect((await ix.search('common odd')).total).toBe(200);
});

test('search as you type', async () => {
    const ix = await index(docs, basic);
    const total = async q => (await ix.search(q, { prefixLast: true })).total;
    expect(await total('qui')).toBe(3);
    expect(await total('"a lazy d')).toBe(1); // one letter: ignored until the next
    expect(await total('"a lazy do')).toBe(0);
    expect(await total('lazy ')).toBe(2);
    expect(await total('lazy d')).toBe(2);
});

test('groups: ranges, counts, filter, preferred first', async () => {
    const recs = [{ text: 'fox', g: 'en' }, { text: 'лиса fox', g: 'ru' }, { text: 'fox fox', g: 'en' }, { text: 'fox', g: 'ru' }];
    const ix = await index(recs, basic, { group: r => r.g, store: ['text'] });
    expect(ix.meta.groups).toEqual([{ name: 'en', from: 0, to: 2 }, { name: 'ru', from: 2, to: 4 }]);
    const all = await ix.search('fox', { prefer: ['ru'] });
    expect(all.counts).toEqual({ en: 2, ru: 2 });
    expect(all.hits.map(h => h.group)).toEqual(['ru', 'ru', 'en', 'en']);
    expect(all.hits[0].doc).toEqual({ text: expect.any(String) }); // only stored fields
    const ru = await ix.search('fox', { groups: ['ru'] });
    expect([ru.total, ru.counts.en]).toEqual([2, 2]);
});

test('mixed languages: folding by script', async () => {
    const ix = await index([{ text: 'Ѻ҆́ч҃е на́шъ' }, { text: 'Πάτερ ἡμῶν' }, { text: 'Notre Père' }, { text: '天父' }], mixed);
    for (const q of ['отче наш', 'πατερ', 'pere', '天父']) expect((await ix.search(q)).total).toBe(1);
});
