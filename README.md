# hayfind

Full-text search for static websites: no server, no database.

- **Static.** A build step (a [Bun](https://bun.sh) CLI) turns your documents into an index split
  into small files. The browser fetches only the few files a query needs.
- **Phrase search.** The index keeps word positions: `"exact phrase"`, `prefix*`, `-exclude`.
- **Original snippets.** Words are folded for matching (case, accents, spelling variants), but
  results show and highlight the original text.
- **Any language.** Languages are small plug-in modules (`tokenize`, `fold`). Built in: a generic
  one for alphabetic scripts, Chinese, and Church Slavonic (titlo abbreviations, old letters,
  numerals), so that a query in modern Russian spelling finds Church Slavonic text.

Status: early development.

## License

MIT
