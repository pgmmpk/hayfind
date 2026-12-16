import { tokenizer } from '../words.js';

export const tokenize = tokenizer(/\p{sc=Han}|(?:(?!\p{sc=Han})[\p{L}\p{M}\p{N}])+/gu); // one token per ideograph
export const fold = word => word.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/ς/g, 'σ');

export default { name: 'basic', tokenize, fold };
