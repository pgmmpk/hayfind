import { tokenizer } from '../words.js';
import basic from './basic.js';
import cu from './cu.js';

export const tokenize = tokenizer(/\p{sc=Han}|(?:(?!\p{sc=Han})[\p{L}\p{M}\p{N}҂])+/gu);
export const fold = word => (/\p{sc=Cyrl}/u.test(word) ? cu : basic).fold(word);

export default { name: 'mixed', tokenize, fold };
