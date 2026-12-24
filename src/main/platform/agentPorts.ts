/**
 * 平台层：AgentSubsystem 两个端口的 Electron 适配器（服务层不 import electron，这里可以）。
 *   electronNotifications：系统通知（Windows 上要先 app.setAppUserModelId 才显示）；点击 → 显示窗口 + 广播 app:select-session 由装配层传 onClick；
 *     弹出的通知持有到点击 / 关闭 / 失败（最多 20 条），否则被回收后点击收不到（keepAlive）
 *   electronBadge：托盘图标（TrayHandle.setBadge，计数没变它自己不重复设置，黄时自己闪）+ 任务栏按钮 overlay（setOverlayIcon，静态），
 *     两处都按 等你确认（黄点）> 已完成（蓝点）> 运行中（绿点）> 无 的优先级选图
 * tray / window / overlay 图都以 getter 传入：它们在 whenReady 里才创建（子系统在 ready 之前就装配好了）、before-quit 会置空
 */
import { Notification, type BrowserWindow, type NativeImage } from 'electron'
import type { BadgePort, NotificationPort } from '../agent/AgentSubsystem'
import type { TrayHandle } from '../tray'
import { createKeepAlive } from './keepAlive'

export interface ElectronNotificationsDeps {
  /** 烟测模式不弹（避免往通知中心堆 toast） */
  silent: boolean
  /** 用户点了通知：装配层显示窗口并让渲染进程切到该会话 */
  onClick: (sessionId: string) => void
}

/**
 * 同时持有的通知上限：Windows 上横幅超时收进通知中心时不发 close（2026-12-24 实测），不封顶会随常驻越积越多；
 * 通知按「同会话同状态一次」去重，20 条足够覆盖还留在通知中心里、值得点的那些
 */
const MAX_HELD_NOTIFICATIONS = 20

export function electronNotifications(deps: ElectronNotificationsDeps): NotificationPort {
  // Notification 被垃圾回收后点击事件就丢了（点右下角的通知没反应）：持有到 click / close / failed 为止
  const held = createKeepAlive<Notification>(MAX_HELD_NOTIFICATIONS)
  return {
    isSupported: () => !deps.silent && Notification.isSupported(),
    show(sessionId, text) {
      const notification = new Notification({ title: text.title, body: text.body })
      notification.on('click', () => {
        held.release(notification)
        deps.onClick(sessionId)
      })
      notification.on('close', () => held.release(notification))
      notification.on('failed', () => held.release(notification))
      held.hold(notification)
      notification.show()
    },
  }
}

export interface ElectronBadgeDeps {
  tray: () => TrayHandle | null
  window: () => BrowserWindow | null
  /** 任务栏 overlay 的黄点 / 蓝点 / 绿点图（resources/overlay-blocked.png / overlay-done.png / overlay-working.png，16×16）；ready 之前为 null */
  overlays: () => { blocked: NativeImage; done: NativeImage; working: NativeImage } | null
}

/** overlay 静态不闪（每 0.5 s 换 overlay 会让任务栏按钮一直抖，闪烁只在托盘）；优先级与托盘一致 */
export function electronBadge(deps: ElectronBadgeDeps): BadgePort {
  return {
    setCounts(counts) {
      deps.tray()?.setBadge(counts)
      const win = deps.window()
      const overlays = deps.overlays()
      if (!win || win.isDestroyed() || !overlays) return
      if (counts.blocked > 0) {
        win.setOverlayIcon(overlays.blocked, `${counts.blocked} 个会话等你确认`)
      } else if (counts.done > 0) {
        win.setOverlayIcon(overlays.done, `${counts.done} 个会话已完成`)
      } else if (counts.working > 0) {
        win.setOverlayIcon(overlays.working, `${counts.working} 个会话运行中`)
      } else {
        win.setOverlayIcon(null, '')
      }
    },
  }
}
