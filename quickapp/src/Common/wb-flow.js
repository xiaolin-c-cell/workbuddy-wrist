/**
 * wb-flow.js — 发送流程的状态机（纯逻辑，无 UI 依赖，便于单测）。

 * 规则（用户要求“要点两下才真正发送”）：
 *   1. 未选中答案（选项或自由输入）→ 点发送无反应，提示先选；
 *   2. 第 1 次点发送 → 进入 armed（待确认），3 秒内有效；
 *   3. 第 2 次点发送（armed 状态）→ 真正提交；
 *   4. 3 秒内没点第 2 下 → 自动复位并提示超时；
 *   5. 期间换了选项/改了文字 → 立即解除 armed（防止“选 A 却发了 B”）。
 *
 * 页面（index.ux）只负责把 UI 事件喂给这个状态机。
 */

export var ARM_MS = 3000;

export function createFlow () {
  var state = { picked: -1, kbText: '', armed: false, timer: null };
  var handlers = { onChange: function () {}, onCommit: function () {}, onTimeout: function () {} };

  function hasAnswer () {
    /* picked: -1=未选, -2=自由输入, >=0=选项索引 */
    if (state.picked >= 0) return true;
    return state.picked === -2 && state.kbText.trim() !== '';
  }

  function disarm () {
    state.armed = false;
    if (state.timer !== null) {
      clearTimeout(state.timer);
      state.timer = null;
    }
  }

  function view () {
    return {
      picked: state.picked,
      armed: state.armed,
      canSend: hasAnswer(),
      label: hasAnswer()
        ? (state.armed ? '再点一次确认发送' : '发送')
        : '发送（先选一个）'
    };
  }

  function notify () { handlers.onChange(view()); }

  return {
    state: state,
    hasAnswer: hasAnswer,
    view: view,
    on (ev, fn) { handlers[ev] = fn; },
    pick (idx) {
      state.picked = idx;
      disarm();
      notify();
    },
    setText (text) {
      state.kbText = text || '';
      state.picked = -2;
      disarm();
      notify();
    },
    tapSend () {
      if (!hasAnswer()) {
        return { action: 'blocked' };
      }
      if (!state.armed) {
        state.armed = true;
        var self = this;
        // 走 setTimeout 以便在真机无 UI 定时也能用
        state.timer = setTimeout(function () {
          state.timer = null;
          state.armed = false;
          handlers.onTimeout();
          notify();
        }, ARM_MS);
        notify();
        return { action: 'armed' };
      }
      disarm();
      notify();
      handlers.onCommit({
        picked: state.picked,
        kbText: state.kbText,
        text: state.picked === -2 ? state.kbText.trim() : null
      });
      return { action: 'committed' };
    },
    disarm: disarm
  };
}
