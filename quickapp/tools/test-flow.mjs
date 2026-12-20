#!/usr/bin/env node
/**
 * test-flow.mjs — 用 Node 跑快应用状态机与键盘逻辑的单测（不上手环也能验）。
 * 运行：node tools/test-flow.mjs   （从 quickapp-workbuddy 目录）
 */
import { createFlow, ARM_MS } from '../src/Common/wb-flow.js';

let pass = 0, fail = 0;
function ok(cond, name) {
  if (cond) { pass++; console.log('  PASS', name); }
  else { fail++; console.log('  FAIL', name); }
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let flow = createFlow();
let commits = 0, timeouts = 0;
flow.on('onCommit', () => { commits++; });
flow.on('onTimeout', () => { timeouts++; });

// 未选择，点发送无效
let r = flow.tapSend();
ok(r.action === 'blocked', '未选择时点发送被拦截');
ok(commits === 0, '未提交');

// 选中选项后，第一次发送进入待确认
flow.pick(1);
ok(flow.view().canSend === true, '选中后可发送');
ok(flow.view().label === '发送', '首次标签为“发送”');
r = flow.tapSend();
ok(r.action === 'armed', '第一次点发送进入待确认');
ok(flow.view().armed === true && flow.view().label === '再点一次确认发送', '待确认标签变化');
ok(commits === 0, '第一次点没有提交');

// 第二次才会真的提交
r = flow.tapSend();
ok(r.action === 'committed' && commits === 1, '第二次点才提交');
ok(flow.view().armed === false, '提交后复位');

// 待确认后换选项 → 立即解除（防止“选 A 却发了 B”）
flow.pick(0);
flow.tapSend();
ok(flow.view().armed === true, '进入待确认');
flow.pick(1);
ok(flow.view().armed === false, '换选项解除待确认');
ok(commits === 1, '换选项不提交');

// 超时：待确认后等 3 秒自动复位并回调 onTimeout
flow.pick(0);
flow.tapSend();
ok(flow.view().armed === true, '再次进入待确认');
await sleep(ARM_MS + 200);
ok(flow.view().armed === false, '超时后复位');
ok(timeouts === 1, '超时回调触发');
r = flow.tapSend();
ok(r.action === 'armed', '超时后再点一下只进入待确认（需重新点两下）');

// 自由输入：空白不能发，有字能发
flow = createFlow();
flow.setText('   ');
ok(flow.view().canSend === false, '空白输入不能发');
flow.setText('hello');
ok(flow.view().canSend === true, '有字输入能发');
r = flow.tapSend();
ok(r.action === 'armed', '输入后第一次点进入待确认');
r = flow.tapSend();
ok(r.action === 'committed', '输入后第二次点提交');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
