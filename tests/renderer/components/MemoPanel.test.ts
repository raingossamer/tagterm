import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import MemoPanel from '../../../src/renderer/src/components/MemoPanel.vue'
import { useMemoStore } from '../../../src/renderer/src/stores/memo'
import { installFakeMemoApi, makeMemo } from '../fakeApi'
import type { MemoWindowApi } from '@shared/api'

// memo-floating-window：备忘小窗的整页（迁移自原 MemoModal 的测试，弹窗特有的遮罩 / 「完成」按钮已取消）
/** 本地时间：2026-11-06 周五 = 2026 W45（11/2–11/8） */
const at = (m: number, d: number, h = 12): string => new Date(2026, m - 1, d, h).toISOString()
const now = new Date(2026, 10, 6, 12)

describe('MemoPanel：备忘小窗', () => {
  let api: MemoWindowApi
  let focusInput: (() => void) | null = null
  let wrapper: VueWrapper | null = null
  const carried = makeMemo({ text: '上周没做完', createdAt: at(10, 28) })
  const fresh = makeMemo({ text: '本周新加', createdAt: at(11, 5) })
  const doneThis = makeMemo({
    text: '本周做完',
    createdAt: at(11, 3),
    done: true,
    doneAt: at(11, 4),
  })
  const doneLast = makeMemo({
    text: '上周做完',
    createdAt: at(10, 27),
    done: true,
    doneAt: at(10, 30),
  })
  const doneOld = makeMemo({
    text: '三周前做完',
    createdAt: at(10, 12),
    done: true,
    doneAt: at(10, 14),
  })

  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
    focusInput = null
    api = installFakeMemoApi({
      memoWindow: {
        onFocusInput: (cb) => {
          focusInput = cb
          return () => {}
        },
      },
    })
    useMemoStore().items = [fresh, doneThis, doneLast, carried, doneOld]
  })
  afterEach(() => {
    wrapper?.unmount()
    wrapper = null
  })

  function open(): VueWrapper {
    wrapper = mount(MemoPanel, { props: { now }, attachTo: document.body })
    return wrapper
  }
  const texts = (w: VueWrapper, scope = ''): string[] =>
    w.findAll(`${scope} [data-test=memo-text]`).map((t) => t.text())

  it('标题栏写本周的周号与起止；进度「已完成 1 / 3」；待办在上（延续来的标「自 W44」）、已完成一组在下；往周做完的不在本周', () => {
    const w = open()

    expect(w.find('[data-test=memo-week-name]').text()).toBe('W45')
    expect(w.find('[data-test=memo-week-range]').text()).toBe('11/2–11/8')
    expect(w.find('[data-test=memo-progress]').text()).toBe('已完成 1 / 3')
    expect(texts(w, '[data-test=memo-todo]')).toEqual(['上周没做完', '本周新加'])
    expect(w.find('[data-test=memo-todo-count]').text()).toBe('2')
    expect(texts(w, '[data-test=memo-done-list]')).toEqual(['本周做完'])
    expect(w.find('[data-test=memo-done-count]').text()).toBe('1')
    expect(w.findAll('[data-test=memo-carried]').map((t) => t.text())).toEqual(['自 W44'])
    const doneRow = w.find('[data-test=memo-done-list] [data-test=memo-item]')
    expect(doneRow.classes()).toContain('done')
    expect((doneRow.find('[data-test=memo-done]').element as HTMLInputElement).checked).toBe(true)
  })

  it('打开时焦点在输入框；回车添加后清空、焦点留在原处；空白不添加', async () => {
    const w = open()
    const input = w.find('[data-test=memo-input]')
    expect(document.activeElement).toBe(input.element)

    await input.setValue('  ')
    await input.trigger('keydown', { key: 'Enter' })
    expect(api.memo.create).not.toHaveBeenCalled()

    await input.setValue('写周报')
    await input.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(api.memo.create).toHaveBeenCalledWith('写周报')
    expect((input.element as HTMLInputElement).value).toBe('')
    expect(document.activeElement).toBe(input.element)
  })

  it('主进程让聚焦输入框（热键 / 托盘再次打开）：翻在往周时回到本周，焦点进输入框', async () => {
    const w = open()
    await w.find('[data-test=memo-prev]').trigger('click')
    expect(w.find('[data-test=memo-input]').exists()).toBe(false)
    ;(document.activeElement as HTMLElement | null)?.blur()

    focusInput!()
    await flushPromises()
    expect(w.find('[data-test=memo-week-name]').text()).toBe('W45')
    expect(document.activeElement).toBe(w.find('[data-test=memo-input]').element)
  })

  it('添加失败：标题栏下红字写原因、输入框保留原文；下一次成功后红字消失', async () => {
    let fail = true
    api.memo.create = async (text) => {
      if (fail) throw new Error('写盘失败')
      return makeMemo({ text })
    }
    const w = open()
    const input = w.find('[data-test=memo-input]')
    await input.setValue('写周报')
    await input.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(w.find('[data-test=memo-error]').text()).toBe('写盘失败')
    expect((input.element as HTMLInputElement).value).toBe('写周报')

    fail = false
    await input.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(w.find('[data-test=memo-error]').exists()).toBe(false)
  })

  it('勾选 / 取消勾选；删除不弹确认', async () => {
    const w = open()
    const todo = w.findAll('[data-test=memo-todo] [data-test=memo-item]')
    const done = w.findAll('[data-test=memo-done-list] [data-test=memo-item]')

    await todo[0]!.find('[data-test=memo-done]').setValue(true)
    await done[0]!.find('[data-test=memo-done]').setValue(false)
    await todo[1]!.find('[data-test=memo-remove]').trigger('click')

    expect(api.memo.update).toHaveBeenNthCalledWith(1, carried.id, { done: true })
    expect(api.memo.update).toHaveBeenNthCalledWith(2, doneThis.id, { done: false })
    expect(api.memo.remove).toHaveBeenCalledWith(fresh.id)
  })

  it('点文字就地改：回车提交；改成空白还原不提交；编辑框里的 Esc 只取消编辑、不关小窗', async () => {
    const w = open()
    const second = (): ReturnType<VueWrapper['find']> =>
      w.findAll('[data-test=memo-todo] [data-test=memo-text]')[1]!
    await second().trigger('click')
    let edit = w.find('[data-test=memo-edit]')
    expect(document.activeElement).toBe(edit.element)
    await edit.setValue('本周新加（改）')
    await edit.trigger('keydown', { key: 'Enter' })
    expect(api.memo.update).toHaveBeenCalledWith(fresh.id, { text: '本周新加（改）' })
    expect(w.find('[data-test=memo-edit]').exists()).toBe(false)

    await second().trigger('click')
    edit = w.find('[data-test=memo-edit]')
    await edit.setValue('   ')
    await edit.trigger('keydown', { key: 'Enter' })
    expect(api.memo.update).toHaveBeenCalledTimes(1)

    await second().trigger('click')
    w.find('[data-test=memo-edit]').element.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    )
    await flushPromises()
    expect(w.find('[data-test=memo-edit]').exists()).toBe(false)
    expect(api.memoWindow.close).not.toHaveBeenCalled()
  })

  it('‹ 翻到往周只读：顶部「只读」与「这一周完成了 N 项」，只有那一周做完的，没有输入框、删除，勾选框不可用、文字不能改；最早一周不能再往前，本周不能往后；「回到本周」', async () => {
    const w = open()
    expect(w.find('[data-test=memo-next]').attributes('disabled')).toBeDefined()
    expect(w.find('[data-test=memo-readonly]').exists()).toBe(false)

    await w.find('[data-test=memo-prev]').trigger('click')
    expect(w.find('[data-test=memo-week-name]').text()).toBe('W44')
    expect(w.find('[data-test=memo-week-range]').text()).toBe('10/26–11/1')
    expect(w.find('[data-test=memo-readonly]').text()).toContain('W44 · 只读')
    expect(w.find('[data-test=memo-readonly]').text()).toContain('这一周完成了 1 项')
    expect(w.find('[data-test=memo-progress]').exists()).toBe(false)
    expect(texts(w)).toEqual(['上周做完'])
    expect(w.find('[data-test=memo-input]').exists()).toBe(false)
    expect(w.find('[data-test=memo-remove]').exists()).toBe(false)
    expect(w.find('[data-test=memo-done]').attributes('disabled')).toBeDefined()
    await w.findAll('[data-test=memo-text]')[0]!.trigger('click')
    expect(w.find('[data-test=memo-edit]').exists()).toBe(false)

    await w.find('[data-test=memo-prev]').trigger('click')
    expect(w.find('[data-test=memo-empty]').text()).toBe('这一周没有完成的事项')
    await w.find('[data-test=memo-prev]').trigger('click')
    expect(texts(w)).toEqual(['三周前做完'])
    expect(w.find('[data-test=memo-prev]').attributes('disabled')).toBeDefined()

    await w.find('[data-test=memo-back]').trigger('click')
    expect(w.find('[data-test=memo-week-name]').text()).toBe('W45')
    expect(w.find('[data-test=memo-input]').exists()).toBe(true)
  })

  it('本周没有事项时提示、不显示进度；Esc 与标题栏 × 都关掉小窗', async () => {
    useMemoStore().items = []
    const w = open()
    expect(w.find('[data-test=memo-empty]').text()).toContain('本周还没有事项')
    expect(w.find('[data-test=memo-progress]').exists()).toBe(false)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await w.find('[data-test=memo-close]').trigger('click')
    expect(api.memoWindow.close).toHaveBeenCalledTimes(2)
  })

  it('「已完成」一组可以折叠，折叠与否记在 localStorage（tagterm.memoDoneCollapsed），重开仍在', async () => {
    let w = open()
    await w.find('[data-test=memo-done-toggle]').trigger('click')
    expect(w.find('[data-test=memo-done-list]').exists()).toBe(false)
    expect(localStorage.getItem('tagterm.memoDoneCollapsed')).toBe('1')

    w.unmount()
    w = open()
    expect(w.find('[data-test=memo-done-list]').exists()).toBe(false)
    await w.find('[data-test=memo-done-toggle]').trigger('click')
    expect(w.find('[data-test=memo-done-list]').exists()).toBe(true)
    expect(localStorage.getItem('tagterm.memoDoneCollapsed')).toBe('0')
  })

  it('单击本周待办的把手切换标红（没标红 → 标红，已标红 → 取消）；已完成与往周的把手单击什么都不做', async () => {
    useMemoStore().items = [fresh, { ...carried, urgent: true }, doneThis, doneLast, doneOld]
    const w = open()
    const grips = (): ReturnType<VueWrapper['findAll']> =>
      w.findAll('[data-test=memo-todo] [data-test=memo-grip]')

    await grips()[0]!.trigger('click') // 「上周没做完」已标红
    await grips()[1]!.trigger('click') // 「本周新加」
    await w.find('[data-test=memo-done-list] [data-test=memo-grip]').trigger('click')
    await flushPromises()
    expect(api.memo.update).toHaveBeenNthCalledWith(1, carried.id, { urgent: false })
    expect(api.memo.update).toHaveBeenNthCalledWith(2, fresh.id, { urgent: true })
    expect(api.memo.update).toHaveBeenCalledTimes(2)

    await w.find('[data-test=memo-prev]').trigger('click')
    await w.find('[data-test=memo-grip]').trigger('click')
    await flushPromises()
    expect(api.memo.update).toHaveBeenCalledTimes(2)
  })

  it('标红的待办整行标 urgent（文字变红）；已完成里的标红事项不标；把手提示与底部提示条写明单击标红、拖动排序', () => {
    useMemoStore().items = [{ ...fresh, urgent: true }, carried, { ...doneThis, urgent: true }]
    const w = open()
    const todo = w.findAll('[data-test=memo-todo] [data-test=memo-item]')
    const doneRow = w.find('[data-test=memo-done-list] [data-test=memo-item]')

    expect(todo.map((r) => r.classes().includes('urgent'))).toEqual([false, true])
    expect(doneRow.classes()).not.toContain('urgent')
    expect(todo[0]!.find('[data-test=memo-grip]').attributes('title')).toBe(
      '单击标红 / 取消标红；拖动调整顺序，或拖到终端插入光标处',
    )
    expect(doneRow.find('[data-test=memo-grip]').attributes('title')).toBe('拖到终端，插入到光标处')
    expect(w.find('[data-test=memo-hint]').text()).toContain('单击 ⠿ 标红，拖动 ⠿ 排序或拖到终端')
  })

  it('拖出：只有把手可拖，拖的是这条事项的文字（text/plain）；拖动中那一行变淡，松手复原', async () => {
    const w = open()
    const row = w.findAll('[data-test=memo-todo] [data-test=memo-item]')[1]!
    expect(row.attributes('draggable')).toBeUndefined()
    const grip = row.find('[data-test=memo-grip]')
    expect(grip.attributes('draggable')).toBe('true')

    const data: Record<string, string> = {}
    const transfer = {
      effectAllowed: 'all',
      setData: (type: string, value: string) => {
        data[type] = value
      },
    }
    const start = new Event('dragstart', { bubbles: true })
    Object.defineProperty(start, 'dataTransfer', { value: transfer })
    grip.element.dispatchEvent(start)
    await flushPromises()
    expect(data).toEqual({ 'text/plain': '本周新加' })
    expect(transfer.effectAllowed).toBe('copyMove') // 待办：可拖进终端（copy）也可在列表里排序（move）
    expect(row.classes()).toContain('dragging')

    grip.element.dispatchEvent(new Event('dragend', { bubbles: true }))
    await flushPromises()
    expect(row.classes()).not.toContain('dragging')

    // 已完成的只能拖进终端
    const doneStart = new Event('dragstart', { bubbles: true })
    Object.defineProperty(doneStart, 'dataTransfer', { value: transfer })
    w.find('[data-test=memo-done-list] [data-test=memo-grip]').element.dispatchEvent(doneStart)
    expect(transfer.effectAllowed).toBe('copy')
  })

  describe('待办列表内拖放排序', () => {
    const extra = makeMemo({ text: '第三条', createdAt: at(11, 5) })
    const rows = (w: VueWrapper): ReturnType<VueWrapper['findAll']> =>
      w.findAll('[data-test=memo-todo] [data-test=memo-item]')

    /** happy-dom 不排版：给每行一个 30 px 高的假位置，第 i 行在 100 + 30i */
    function layout(w: VueWrapper): void {
      rows(w).forEach((r, i) => {
        Object.defineProperty(r.element, 'getBoundingClientRect', {
          value: () => ({
            top: 100 + 30 * i,
            height: 30,
            bottom: 130 + 30 * i,
            left: 0,
            right: 300,
          }),
        })
      })
    }
    function dragStart(el: Element): void {
      const e = new Event('dragstart', { bubbles: true })
      Object.defineProperty(e, 'dataTransfer', {
        value: { effectAllowed: 'all', setData: () => {} },
      })
      el.dispatchEvent(e)
    }
    /** 在第 row 行的上半（offset 5）或下半（offset 25）拖过 / 松手，返回事件（看 defaultPrevented 与 dropEffect） */
    function dragAt(w: VueWrapper, type: 'dragover' | 'drop', row: number, offset: number): Event {
      const e = new Event(type, { bubbles: true, cancelable: true })
      const transfer = { dropEffect: 'none' }
      Object.defineProperty(e, 'clientY', { value: 100 + 30 * row + offset })
      Object.defineProperty(e, 'dataTransfer', { value: transfer })
      rows(w)[row]!.element.dispatchEvent(e)
      return e
    }

    beforeEach(() => {
      useMemoStore().items = [fresh, carried, extra, doneThis]
    })

    it('拖「第三条」到第一行的上半：插入线在第一行上沿，松手提交新顺序（不在本地先改），线消失', async () => {
      const w = open()
      layout(w)
      dragStart(rows(w)[2]!.find('[data-test=memo-grip]').element)

      const over = dragAt(w, 'dragover', 0, 5)
      await flushPromises()
      expect(over.defaultPrevented).toBe(true)
      expect((over as unknown as { dataTransfer: DataTransfer }).dataTransfer.dropEffect).toBe(
        'move',
      )
      expect(rows(w)[0]!.classes()).toContain('drop-before')

      dragAt(w, 'drop', 0, 5)
      await flushPromises()
      expect(api.memo.reorder).toHaveBeenCalledWith([extra.id, carried.id, fresh.id])
      expect(texts(w, '[data-test=memo-todo]')).toEqual(['上周没做完', '本周新加', '第三条'])
      expect(w.findAll('.drop-before, .drop-after')).toHaveLength(0)
    })

    it('下半插到后面；落点就是原位不显示插入线、松手不提交', async () => {
      const w = open()
      layout(w)
      dragStart(rows(w)[0]!.find('[data-test=memo-grip]').element)

      dragAt(w, 'dragover', 1, 25)
      await flushPromises()
      expect(rows(w)[1]!.classes()).toContain('drop-after')

      const same = dragAt(w, 'dragover', 1, 5) // 「上周没做完」插到第二行前面 = 原位
      await flushPromises()
      expect(same.defaultPrevented).toBe(false)
      expect(w.findAll('.drop-before, .drop-after')).toHaveLength(0)
      dragAt(w, 'drop', 1, 5)
      await flushPromises()
      expect(api.memo.reorder).not.toHaveBeenCalled()
    })

    it('只认小窗里拖出的待办：别处拖来的文字、拖已完成的事项都不显示插入线、不提交', async () => {
      const w = open()
      layout(w)

      const external = dragAt(w, 'dragover', 0, 5)
      expect(external.defaultPrevented).toBe(false)

      dragStart(w.find('[data-test=memo-done-list] [data-test=memo-grip]').element)
      const done = dragAt(w, 'dragover', 0, 5)
      dragAt(w, 'drop', 0, 5)
      await flushPromises()
      expect(done.defaultPrevented).toBe(false)
      expect(w.findAll('.drop-before, .drop-after')).toHaveLength(0)
      expect(api.memo.reorder).not.toHaveBeenCalled()
    })

    it('拖出待办列表（往终端去）插入线消失；拖动结束插入线消失', async () => {
      const w = open()
      layout(w)
      const grip = rows(w)[2]!.find('[data-test=memo-grip]').element
      dragStart(grip)
      dragAt(w, 'dragover', 0, 5)
      await flushPromises()
      expect(w.findAll('.drop-before')).toHaveLength(1)

      // 离开列表：relatedTarget 是列表外的元素（或拖出窗口时为 null）
      const leave = new Event('dragleave', { bubbles: true })
      Object.defineProperty(leave, 'relatedTarget', { value: document.body })
      w.find('[data-test=memo-todo] .items').element.dispatchEvent(leave)
      await flushPromises()
      expect(w.findAll('.drop-before, .drop-after')).toHaveLength(0)

      dragAt(w, 'dragover', 0, 5)
      await flushPromises()
      expect(w.findAll('.drop-before')).toHaveLength(1)
      grip.dispatchEvent(new Event('dragend', { bubbles: true }))
      await flushPromises()
      expect(w.findAll('.drop-before, .drop-after')).toHaveLength(0)
      expect(api.memo.reorder).not.toHaveBeenCalled()
    })
  })
})
