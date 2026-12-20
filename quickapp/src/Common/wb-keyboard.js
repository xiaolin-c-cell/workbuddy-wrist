/* wb-keyboard.js — 自绘九宫格键盘的纯数据（无 UI 依赖，可单独在 Node 里跑单测） */

export const KEYS = [
  { k: '1', t: '1' }, { k: '2', t: '2' }, { k: '3', t: '3' },
  { k: '4', t: '4' }, { k: '5', t: '5' }, { k: '6', t: '6' },
  { k: '7', t: '7' }, { k: '8', t: '8' }, { k: '9', t: '9' },
  { k: '0', t: '0' }, { k: 'del', t: '删除' }, { k: 'space', t: '空格', wide: true }
];

export function appendChar (buf, ch) {
  if (ch === 'del') return buf.slice(0, -1);
  if (ch === 'space') return buf + ' ';
  return buf + ch;
}

export function normalizeText (s) {
  return (s || '').replace(/\s+$/, '');
}
