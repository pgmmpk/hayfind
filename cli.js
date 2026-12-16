#!/usr/bin/env bun
import { build, parseFields } from './src/build.js';
import { open } from './src/search.js';
import { parseArgs } from 'node:util';
import { resolve, dirname } from 'node:path';
import { mkdir } from 'node:fs/promises';

const { values: o, positionals: [cmd, ...args] } = parseArgs({
    allowPositionals: true,
    options: {
        out: { type: 'string', short: 'o' }, lang: { type: 'string', default: 'basic' },
        fields: { type: 'string', default: 'title:3,text' }, n: { type: 'string', short: 'n', default: '10' },
        prefix: { type: 'boolean' },
    },
});

const language = async name => (await import(/[./]/.test(name) ? resolve(name) : `./src/lang/${name}.js`)).default;

if (cmd === 'index') {
    if (!args[0] || !o.out) throw new Error('usage: hayfind index <records.jsonl> -o <dir>');
    const text = await Bun.file(args[0]).text();
    const records = text.trimStart().startsWith('[') ? JSON.parse(text) : text.split('\n').filter(Boolean).map(l => JSON.parse(l));
    const t = performance.now();
    const files = build(records, { lang: await language(o.lang), fields: parseFields(o.fields) });
    let bytes = 0;
    for (const [path, content] of Object.entries(files)) {
        await mkdir(dirname(resolve(o.out, path)), { recursive: true });
        await Bun.write(resolve(o.out, path), content);
        bytes += Buffer.byteLength(content);
    }
    console.log(`${records.length} records → ${Object.keys(files).length} files, ${(bytes / 1e6).toFixed(1)} MB, ${((performance.now() - t) / 1000).toFixed(1)} s`);
} else if (cmd === 'search') {
    const [dir, ...q] = args;
    const index = await open(null, { load: path => Bun.file(resolve(dir, path)).json() });
    const t = performance.now();
    const { total, hits } = await index.search(q.join(' '), { limit: +o.n, prefixLast: o.prefix });
    const ms = (performance.now() - t).toFixed(0);
    const plain = html => html.replace(/<mark>/g, '\x1b[1;31m').replace(/<\/mark>/g, '\x1b[0m')
        .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n));
    for (const h of hits) console.log(`\x1b[1m${h.doc.title ?? h.doc.id ?? h.id}\x1b[0m  ${h.doc.url ?? ''}  (${h.score.toFixed(2)})\n  ${plain(h.snippet)}\n`);
    console.log(`${total} found, ${ms} ms`);
} else {
    console.log('hayfind index <records.jsonl> -o <dir> [--lang basic|cu|./lang.js] [--fields title:3,text]\nhayfind search <dir> <query> [-n 10] [--prefix]');
}
