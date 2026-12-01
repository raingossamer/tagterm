import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MemoStore } from '../../src/main/store/MemoStore'
import type { MemoItem } from '@shared/models'

// 用真实临时目录，不 mock fs
describe('MemoStore', () => {
  let dir: string
  let clock: Date
  const now = (): Date => clock
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'tagterm-memo-'))
    clock = new Date('2026-11-06T02:00:00.000Z')
  })
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  async function open(onChanged?: (items: MemoItem[]) => void): Promise<MemoStore> {
    const store = new MemoStore(dir, { now, onChanged })
    await store.load()
    return store
  }

  it('文件不存在为空；新建的事项去掉首尾空白、未完成、带创建时间、排在最后，落盘为 memo.json v1 并回调全量', async () => {
    const changes: MemoItem[][] = []
    const store = await open((items) => changes.push(items))
    expect(store.list()).toEqual([])

    const item = await store.create('  写周报 ')

    expect(item).toEqual({
      id: expect.any(String),
      text: '写周报',
      done: false,
      createdAt: '2026-11-06T02:00:00.000Z',
      sortOrder: 1,
    })
    expect(store.list()).toEqual([item])
    expect(changes).toEqual([[item]])
    expect(JSON.parse(readFileSync(join(dir, 'memo.json'), 'utf8'))).toEqual({
      version: 1,
      items: [item],
    })
    const reloaded = await open()
    expect(reloaded.list()).toEqual([item])

    // 排在现有最大值之后（中间删过、手排过也一样）
    expect((await reloaded.create('第二条')).sortOrder).toBe(2)
  })

  it('旧文件里没有 sortOrder 的事项：加载时按创建时间补在已有最大值之后，只改内存、不写盘', async () => {
    const raw = JSON.stringify({
      version: 1,
      items: [
        { id: 'late', text: 'late', done: false, createdAt: '2026-11-03T00:00:00.000Z' },
        { id: 'early', text: 'early', done: false, createdAt: '2026-11-01T00:00:00.000Z' },
        {
          id: 'kept',
          text: 'kept',
          done: false,
          createdAt: '2026-11-05T00:00:00.000Z',
          sortOrder: 5,
        },
      ],
    })
    writeFileSync(join(dir, 'memo.json'), raw)

    const store = await open()

    expect(store.list().map((m) => [m.id, m.sortOrder])).toEqual([
      ['late', 7],
      ['early', 6],
      ['kept', 5],
    ])
    expect(readFileSync(join(dir, 'memo.json'), 'utf8')).toBe(raw)
  })

  it('勾选完成由主进程写完成时间；再勾一次不改原时间；取消勾选删掉 doneAt 键', async () => {
    const store = await open()
    const item = await store.create('买菜')

    clock = new Date('2026-11-07T03:00:00.000Z')
    const done = await store.update(item.id, { done: true })
    expect(done).toMatchObject({ done: true, doneAt: '2026-11-07T03:00:00.000Z' })

    clock = new Date('2026-11-08T03:00:00.000Z')
    expect((await store.update(item.id, { done: true })).doneAt).toBe('2026-11-07T03:00:00.000Z')

    const reopened = await store.update(item.id, { done: false })
    expect(reopened.done).toBe(false)
    expect('doneAt' in reopened).toBe(false)
    const file = JSON.parse(readFileSync(join(dir, 'memo.json'), 'utf8'))
    expect('doneAt' in file.items[0]).toBe(false)
  })

  it('标红：写 urgent 并挪到待办第一位（已完成的不参与重排）；再标一次不挪；取消标红只删键、不动顺序', async () => {
    const store = await open()
    const a = await store.create('a')
    const b = await store.create('b')
    const c = await store.create('c')
    const d = await store.create('d')
    await store.update(d.id, { done: true })
    const order = (): [string, number, boolean | undefined][] =>
      store.list().map((m) => [m.text, m.sortOrder, m.urgent])

    const marked = await store.update(c.id, { urgent: true })

    expect(marked).toMatchObject({ urgent: true, sortOrder: 1 })
    expect(order()).toEqual([
      ['a', 2, undefined],
      ['b', 3, undefined],
      ['c', 1, true],
      ['d', 4, undefined],
    ])
    const file = JSON.parse(readFileSync(join(dir, 'memo.json'), 'utf8'))
    expect(file.items[2]).toMatchObject({ urgent: true, sortOrder: 1 })

    await store.update(b.id, { urgent: true })
    await store.update(c.id, { urgent: true }) // 已标红：不再挪到最前
    expect(order().map(([text, sortOrder]) => [text, sortOrder])).toEqual([
      ['a', 3],
      ['b', 1],
      ['c', 2],
      ['d', 4],
    ])

    const cleared = await store.update(b.id, { urgent: false })
    expect('urgent' in cleared).toBe(false)
    expect(cleared.sortOrder).toBe(1)
    expect('urgent' in JSON.parse(readFileSync(join(dir, 'memo.json'), 'utf8')).items[1]).toBe(
      false,
    )
    expect(a.sortOrder).toBe(1) // 返回给调用方的旧对象不受影响
  })

  it('重排：全部未完成事项 id 的一个排列 → sortOrder 按位置重写为 1..n，写一次、回调一次；已完成的不动', async () => {
    const changes: MemoItem[][] = []
    const store = await open((items) => changes.push(items))
    const a = await store.create('a')
    const b = await store.create('b')
    const c = await store.create('c')
    const d = await store.create('d')
    await store.update(d.id, { done: true })
    const before = changes.length

    await store.reorder([c.id, a.id, b.id])

    expect(changes.length).toBe(before + 1)
    expect(store.list().map((m) => [m.text, m.sortOrder])).toEqual([
      ['a', 2],
      ['b', 3],
      ['c', 1],
      ['d', 4],
    ])
    const file = JSON.parse(readFileSync(join(dir, 'memo.json'), 'utf8'))
    expect(file.items.map((m: MemoItem) => m.sortOrder)).toEqual([2, 3, 1, 4])
  })

  it('重排参数不是全部未完成事项的一个排列（缺 / 多 / 重复 / 含已完成 / 不存在）一律拒绝，什么都不改', async () => {
    const changes: MemoItem[][] = []
    const store = await open((items) => changes.push(items))
    const a = await store.create('a')
    const b = await store.create('b')
    const d = await store.create('d')
    await store.update(d.id, { done: true })
    const before = changes.length
    const message = '排序参数必须是全部未完成备忘事项 id 的一个排列'

    await expect(store.reorder([a.id])).rejects.toThrow(message)
    await expect(store.reorder([b.id, a.id, d.id])).rejects.toThrow(message)
    await expect(store.reorder([a.id, a.id])).rejects.toThrow(message)
    await expect(store.reorder([b.id, 'nope'])).rejects.toThrow(message)
    await expect(store.reorder([b.id, d.id])).rejects.toThrow(message)

    expect(changes.length).toBe(before)
    expect(store.list().map((m) => m.sortOrder)).toEqual([1, 2, 3])
  })

  it('改字去掉首尾空白、改成空白即拒绝；删除；不存在的事项拒绝', async () => {
    const store = await open()
    const item = await store.create('a')

    expect((await store.update(item.id, { text: ' b ' })).text).toBe('b')
    await expect(store.update(item.id, { text: '   ' })).rejects.toThrow('备忘内容不能为空')
    await expect(store.create('  ')).rejects.toThrow('备忘内容不能为空')

    await store.remove(item.id)
    expect(store.list()).toEqual([])
    await expect(store.remove(item.id)).rejects.toThrow(`备忘事项不存在：${item.id}`)
    await expect(store.update('nope', { done: true })).rejects.toThrow('备忘事项不存在：nope')
  })

  it('并发新建排队执行，互不覆盖', async () => {
    const store = await open()
    await Promise.all([store.create('一'), store.create('二'), store.create('三')])

    const reloaded = await open()
    expect(reloaded.list().map((m) => m.text)).toEqual(['一', '二', '三'])
  })

  it('版本高于本程序支持的拒绝加载；格式不对报带路径的错', async () => {
    const file = join(dir, 'memo.json')
    writeFileSync(file, JSON.stringify({ version: 2, items: [] }))
    await expect(new MemoStore(dir).load()).rejects.toThrow(/请升级 TagTerm/)

    writeFileSync(file, JSON.stringify({ version: 1, things: [] }))
    await expect(new MemoStore(dir).load()).rejects.toThrow(`数据文件格式不正确：${file}`)
  })

  it('写盘失败：内存保持改之前、不回调、原样抛', async () => {
    const changes: MemoItem[][] = []
    const store = await open((items) => changes.push(items))
    const item = await store.create('a')
    changes.length = 0
    const file = join(dir, 'memo.json')
    chmodSync(file, 0o444) // 只读：原子写最后一步 rename 覆盖它时 EPERM，原内容保留
    try {
      await expect(store.update(item.id, { done: true })).rejects.toThrow(/EPERM/)
      await expect(store.create('b')).rejects.toThrow(/EPERM/)
      await expect(store.remove(item.id)).rejects.toThrow(/EPERM/)
    } finally {
      chmodSync(file, 0o666)
    }
    expect(store.list()).toEqual([item])
    expect(changes).toEqual([])
  })
})
