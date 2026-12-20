/**
 * wb-store.js — 快应用侧的数据模型与邮箱约定（无 UI 依赖，纯数据）。
 *
 * 真机数据来源（按优先级）：
 *   1. internal://files/wb_state.json —— 由 PC 桥（或真机调试时手工写入）提供：
 *        { "usage": { "plan","credits","total","resetAt" },
 *          "questions": [ { "id","title","options":[{ "label","desc" }],"allowFree":true } ] }
 *   2. 读不到时用 DEMO 数据（离线可用、方便先看交互）。
 */

export const DEMO_USAGE = {
  plan: 'Pro',
  credits: 1234.5,
  total: 2000,
  resetAt: '2026-12-31'
};

export const DEMO_QUESTIONS = [
  {
    id: 'q1',
    title: '这份周报要压缩到 300 字吗？',
    options: [
      { label: '压缩', desc: '保留 3 个要点' },
      { label: '不改', desc: '保持原文' },
      { label: '自己做主', desc: '用键盘输入' }
    ],
    allowFree: true
  }
];

export function usageLine (u) {
  if (!u || typeof u.total !== 'number' || typeof u.credits !== 'number') {
    return '用量：--';
  }
  var pct = u.total > 0 ? Math.round((u.credits / u.total) * 100) : 0;
  return u.plan + ' · ' + u.credits.toFixed(1) + '/' + u.total + ' 积分 (' + pct + '%)';
}

export function remaining (u) {
  if (!u) return 0;
  var r = u.total - u.credits;
  return r < 0 ? 0 : r;
}
