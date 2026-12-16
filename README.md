# hayfind

Full-text search for static websites: no server, no database.

- **Static.** A build step ([Bun](https://bun.sh) CLI) turns your documents into an index split into
  small files. The browser fetches only the few files a query needs.
- **Phrase search.** The index keeps word positions: `"exact phrase"`, `prefix*`, `-exclude`.
- **Original snippets.** Words are folded for matching (case, accents, spelling variants), but
  results show and highlight the original text, as you type.
- **Any language.** Languages are small plug-in modules. Built in: `basic` for alphabetic scripts
  and Chinese, and `cu` for Church Slavonic (titlo abbreviations, old letters, numerals), so that
  `господи помилуй` finds гдⷭ҇и поми́лꙋй, and so does `гдⷭ҇и поми́лꙋй`.

## Index

Records are JSON lines (or a JSON array) of any shape; `--fields` names the ones to search, with
optional weights. Records are stored whole and come back with the results.

```sh
bun cli.js index records.jsonl -o site/search --lang cu --fields title:3,text
bun cli.js search site/search '"отче наш"'
```

## Search in the browser

```js
import { open } from 'hayfind';
const index = await open('/search/');
const { total, hits } = await index.search('"отче наш" иже', { prefixLast: true });
for (const { doc, snippet } of hits) console.log(doc.title, snippet); // snippet: HTML with <mark>
```

Options: `limit`, `offset`, `prefixLast` (search as you type: the last word is a prefix once it has
two letters), `snippetSize` (in words), `snippetFields`. A working page: `demo/index.html?index=<url>`.

## Query syntax

| | |
|---|---|
| `word word` | documents with all of them |
| `"several words"` | the exact phrase |
| `prefix*` | any word starting with it, also last in a phrase: `"отче на*"` |
| `-word`, `-"a phrase"` | without it |

Chinese characters typed together are a phrase: `上帝` matches 上 followed by 帝.

## Languages

A language module is `{ name, tokenize(text) → [[start, end], …], fold(word) → string }`. Pass
your own with `--lang ./my-lang.js` and `open(url, { lang })`. `fold` returning `''` skips a word.

## Index format

| file | read |
|---|---|
| `meta.json` | first: language, fields, document count, shard keys, document chunks |
| `t/<key>.json` | for every query term: `{ term: [[doc id deltas], [BM25 weights × 100]] }` |
| `p/<key>.json` | for phrases only: `{ term: [[position deltas] per document] }` |
| `d/<n>.json` | for the hits shown: the records |

Terms are grouped by their first letters; a group past 64 KB is split by the next letter.

## Credits

Church Slavonic titlo rules come from [slavonic/translator](https://github.com/slavonic/translator)
(`data/untitlo.py`); letter and spelling rules from its `tocivic.py` and from
[Lingua::CU](https://github.com/typiconman/Perl-Lingua-CU) by Aleksandr Andreev.

## License

MIT
