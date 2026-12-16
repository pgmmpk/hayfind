// Titlo rules: slavonic/translator (untitlo.py). Letters and spelling rules: translator's tocivic.py
// and Lingua::CU's cu2ru by Aleksandr Andreev (typiconman/Perl-Lingua-CU).
import TITLO from './cu-titlo.js';
import { tokenizer } from '../words.js';

const TITLO_RULES = TITLO.map(([stem, expansion]) => [new RegExp(stem.replace('\\b', '(?![\\p{L}\\p{M}])'), 'u'), expansion]); // Python's \b knows Cyrillic, JS's doesn't
const ABBREVIATED = /[\u0483\u0487\u2de0-\u2dff]/u;
const NUMERAL_MARKS = /[\u0483\u0300\u0301\u0486\u0311.]/gu;
const THOUSANDS = '\u0482';

const DIGITS = {
    а: 1, в: 2, г: 3, д: 4, є: 5, е: 5, ѕ: 6, з: 7, и: 8, ѳ: 9, і: 10, к: 20, л: 30, м: 40, н: 50,
    ѯ: 60, ѻ: 70, о: 70, п: 80, ч: 90, ҁ: 90, р: 100, с: 200, т: 300, у: 400, ѵ: 400, ф: 500, х: 600,
    ѱ: 700, ѿ: 800, ѡ: 800, ц: 900,
};
const LETTERS_ABOVE_LINE = [...'бвгджзклмнопрстхцчшщ', 'ф', 'ст', 'а', 'е', 'ђ', 'у', 'е', 'ю', 'я', 'я', 'у', 'ю']; // U+2DE0…
const RUSSIAN_LETTER = {
    ѧ: 'я', ꙗ: 'я', ѩ: 'я', ѣ: 'е', є: 'е', ꙋ: 'у', ѹ: 'у', ѫ: 'у', ѭ: 'ю', ѿ: 'от', ѽ: 'о', ѻ: 'о',
    ѡ: 'о', ꙍ: 'о', ꙩ: 'о', ꙫ: 'о', ꙭ: 'о', ꚙ: 'о', і: 'и', ї: 'и', ѱ: 'пс', ѯ: 'кс', ѳ: 'ф', ѕ: 'з',
    ꙁ: 'з', ꙃ: 'з', ꙑ: 'ы', ᲂ: '', ꙉ: 'г', ꙅ: 'з',
};

export function numeral(word) {
    if (!word.includes('\u0483')) return null;
    let total = 0, previous = Infinity, thousands = false, teen = false;
    for (const c of word.normalize('NFC').replace(NUMERAL_MARKS, '')) {
        if (c === THOUSANDS) { thousands = true; continue; }
        const value = DIGITS[c];
        if (value === undefined) return null;
        if (thousands) { total += value * 1000; thousands = false; continue; }
        if (value === 10 && previous < 10 && !teen) teen = true; // 11–19 are written unit first: а҃і
        else if (value >= previous || teen) return null;
        total += value; previous = value;
    }
    return total ? String(total) : null;
}

const expandTitloOnce = w => {
    for (const [re, expansion] of TITLO_RULES) {
        const expanded = w.replace(re, expansion);
        if (expanded !== w) return expanded; // as in untitlo.py: a rule that changes nothing doesn't count
    }
    return w;
};
const expandTitlo = w => {
    for (let pass = 0; pass < 3 && ABBREVIATED.test(w); pass++) w = expandTitloOnce(w); // compounds: бг҃омт҃ере
    return w;
};

export const tokenize = tokenizer(/[\p{L}\p{M}\p{N}\u0482]+/gu);

export function fold(word) {
    let w = word.toLowerCase();
    if (ABBREVIATED.test(w)) {
        w = expandTitlo(w);
        const n = numeral(w);
        if (n) return n;
    }
    w = w.normalize('NFD')
        .replace(/[\u2de0-\u2dff]/gu, c => LETTERS_ABOVE_LINE[c.codePointAt(0) - 0x2de0])
        .replace(/[\u033e\u2e2f]/gu, 'ъ')
        .replace(/ѵ(?=[\u0300\u0301\u030f\u0311\u0486])/gu, 'и').replace(/ѵ/gu, 'в')
        .replace(/\p{M}/gu, '');
    return [...w].map(c => RUSSIAN_LETTER[c] ?? c).join('')
        .replace(/ъи/g, 'ы').replace(/([жшщ])ы/g, '$1и').replace(/([жшщч])я/g, '$1а').replace(/ъ$/, '');
}

export default { name: 'cu', tokenize, fold };
