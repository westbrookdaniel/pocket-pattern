import { curves } from '../audio/expression.js';
export const defaultPoints = (key) => [
  [0, curves[key].base],
  [1, curves[key].base],
];
