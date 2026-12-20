/**
 * wb-fs.js — 快应用 ↔ Canopus wb_bridge 之间的文件邮箱（快应用侧）。
 *
 * 快应用通过 @system.file 的 writeText 把最新“待发事件”写到 internal://files/wb_inbox.txt；
 * wb_bridge 模块侧每 1 秒读一次候选路径（见 canopus-wb-bridge/src/wb_bridge.c 的 s_candidates），
 * 内容变化就调 ctx->notify->post 发系统通知。
 *
 * 写入约定（纯文本，不要 JSON，减少解析负担）：
 *   第 1 行 = 标题（≤ 60 字节）
 *   第 2 行起 = 正文（换行会被模块压成空格）
 *
 * 注意：Vela 的 @system.file 是回调风格（无 Promise），不能用 then。
 * 必须在 manifest.json 的 features 里声明 { "name": "system.file" }。
 */
import file from '@system.file'

export const EMAIL_URI = 'internal://files/wb_inbox.txt'
export const STATE_URI = 'internal://files/wb_state.json'

/** 写邮箱（覆盖写）。返回 Promise<boolean>。 */
export function writeInbox (title, body) {
  var text = String(title || 'WorkBuddy') + '\n' + String(body || '') + '\n'
  return new Promise(function (resolve) {
    file.writeText({
      uri: EMAIL_URI,
      text: text,
      success: function () { resolve(true) },
      fail: function (data, code) {
        console.warn('wb_inbox write fail', code, JSON.stringify(data || {}))
        resolve(false)
      }
    })
  })
}

/** 读邮箱（调试回显用）。 */
export function readInbox () {
  return new Promise(function (resolve) {
    file.readText({
      uri: EMAIL_URI,
      success: function (data) { resolve(data && data.text ? data.text : '') },
      fail: function () { resolve('') }
    })
  })
}

/** 读 wb_state.json（用量 + AskUser 数据，由 PC 桥写入）。解析失败返回 null。 */
export function readState () {
  return new Promise(function (resolve) {
    file.readText({
      uri: STATE_URI,
      success: function (data) {
        try {
          var obj = JSON.parse(data && data.text ? data.text : '{}')
          resolve(obj && typeof obj === 'object' ? obj : null)
        } catch (e) {
          resolve(null)
        }
      },
      fail: function () { resolve(null) }
    })
  })
}

/** 写 wb_state.json（PC 桥在电脑上写不到手环，这个留给真机调试或后续通道）。 */
export function writeState (obj) {
  return new Promise(function (resolve) {
    file.writeText({
      uri: STATE_URI,
      text: JSON.stringify(obj || {}),
      success: function () { resolve(true) },
      fail: function () { resolve(false) }
    })
  })
}
