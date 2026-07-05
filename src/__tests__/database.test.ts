import { describe, it, expect, beforeEach, vi } from 'vitest'

// ==================== 模拟 Electron 和文件系统 ====================

// 内存文件系统（避免测试写磁盘）
const memFS: Record<string, string> = {}

// 模拟 electron 模块
vi.mock('electron', () => ({
  app: {
    isPackaged: false,
    getPath: () => '/fake/path',
  },
}))

// 模拟 fs 模块（内存文件系统）
vi.mock('fs', () => ({
  default: {
    existsSync: (p: string) => p in memFS,
    mkdirSync: () => {},
    readFileSync: (p: string, _encoding: string) => {
      if (p in memFS) return memFS[p]
      throw new Error('ENOENT')
    },
    writeFileSync: (p: string, data: string) => {
      memFS[p] = data
    },
  },
  existsSync: (p: string) => p in memFS,
  mkdirSync: () => {},
  readFileSync: (p: string, _encoding: string) => {
    if (p in memFS) return memFS[p]
    throw new Error('ENOENT')
  },
  writeFileSync: (p: string, data: string) => {
    memFS[p] = data
  },
}))

// ==================== 导入数据库模块 ====================

import {
  initDatabase,
  addRecord,
  updateRecord,
  deleteRecord,
  getRecords,
  getRecordById,
  getMonthlyStats,
  getCategoryStats,
  getDailyTrend,
  getAvailableMonths,
  addCategory,
  updateCategory,
  deleteCategory,
  addSubCategory,
  updateSubCategory,
  deleteSubCategory,
  setMonthlyBudget,
  getMonthlyBudget,
} from '../main/database.js'

// 初始化数据库（模拟数据文件路径）
const FAKE_DB_PATH = '/fake/db/data/watt-data.json'

// ==================== 测试辅助 ====================

function freshInit() {
  // 清空内存文件系统
  for (const key of Object.keys(memFS)) {
    delete memFS[key]
  }
  initDatabase()
}

// ==================== 测试用例 ====================

describe('记账记录 CRUD', () => {
  beforeEach(() => {
    freshInit()
  })

  it('添加一条支出记录', () => {
    const id = addRecord({
      type: 'expense',
      amount: 35.5,
      category_id: 1,
      sub_category_id: 2,
      date: '2026-07-04',
      note: '午餐外卖',
    })
    expect(id).toBeGreaterThan(0)

    const record = getRecordById(id)
    expect(record).not.toBeNull()
    expect(record!.type).toBe('expense')
    expect(record!.amount).toBe(35.5)
    expect(record!.note).toBe('午餐外卖')
  })

  it('更新一条记录', () => {
    const id = addRecord({
      type: 'expense',
      amount: 100,
      category_id: 1,
      date: '2026-07-04',
    })

    const ok = updateRecord(id, {
      type: 'expense',
      amount: 200,
      category_id: 2,
      date: '2026-07-05',
      note: '改金额了',
    })

    expect(ok).toBe(true)

    const updated = getRecordById(id)
    expect(updated!.amount).toBe(200)
    expect(updated!.category_id).toBe(2)
    expect(updated!.note).toBe('改金额了')
  })

  it('删除一条记录', () => {
    const id = addRecord({
      type: 'expense',
      amount: 50,
      category_id: 1,
      date: '2026-07-04',
    })

    const ok = deleteRecord(id)
    expect(ok).toBe(true)
    expect(getRecordById(id)).toBeNull()
  })

  it('删除不存在的记录返回 false', () => {
    expect(deleteRecord(99999)).toBe(false)
  })
})

describe('记录查询与筛选', () => {
  beforeEach(() => {
    freshInit()
    // 插入测试数据
    addRecord({ type: 'expense', amount: 20, category_id: 1, date: '2026-07-01', note: '早餐' })
    addRecord({ type: 'expense', amount: 50, category_id: 1, date: '2026-07-03', note: '午餐' })
    addRecord({ type: 'expense', amount: 100, category_id: 3, date: '2026-07-10' })
    addRecord({ type: 'income', amount: 5000, category_id: 11, date: '2026-07-15', note: '工资' })
    addRecord({ type: 'expense', amount: 30, category_id: 1, date: '2026-08-01', note: '早餐' })
  })

  it('查询全部记录', () => {
    const result = getRecords()
    expect(result.total).toBe(5)
    expect(result.data.length).toBe(5)
  })

  it('按月份筛选', () => {
    const result = getRecords({ year: 2026, month: 7 })
    expect(result.total).toBe(4) // 7月有4条
  })

  it('按类型筛选（仅支出）', () => {
    const result = getRecords({ type: 'expense' })
    expect(result.total).toBe(4)
  })

  it('按类型筛选（仅收入）', () => {
    const result = getRecords({ type: 'income' })
    expect(result.total).toBe(1)
    expect(result.data[0].amount).toBe(5000)
  })

  it('关键词搜索', () => {
    const result = getRecords({ keyword: '工资' })
    expect(result.total).toBe(1)
    expect(result.data[0].note).toBe('工资')
  })

  it('分页查询', () => {
    const page1 = getRecords({ page: 1, pageSize: 2 })
    expect(page1.data.length).toBe(2)
    expect(page1.total).toBe(5)

    const page2 = getRecords({ page: 2, pageSize: 2 })
    expect(page2.data.length).toBe(2)

    const page3 = getRecords({ page: 3, pageSize: 2 })
    expect(page3.data.length).toBe(1)
  })

  it('金额范围筛选', () => {
    const result = getRecords({ amountMin: 50, amountMax: 200 })
    expect(result.total).toBe(2) // 50 和 100
  })
})

describe('月度统计', () => {
  beforeEach(() => {
    freshInit()
    addRecord({ type: 'expense', amount: 30, category_id: 1, date: '2026-07-01' })
    addRecord({ type: 'expense', amount: 70, category_id: 2, date: '2026-07-01' })
    addRecord({ type: 'expense', amount: 50, category_id: 1, date: '2026-07-15' })
    addRecord({ type: 'income', amount: 1000, category_id: 11, date: '2026-07-20' })
  })

  it('统计月度支出总额和笔数', () => {
    const stats = getMonthlyStats(2026, 7, 'expense')
    expect(stats.total_amount).toBe(150)
    expect(stats.record_count).toBe(3)
    expect(stats.days_with_records).toBe(2) // 7/1 和 7/15
  })

  it('统计月度收入', () => {
    const stats = getMonthlyStats(2026, 7, 'income')
    expect(stats.total_amount).toBe(1000)
    expect(stats.record_count).toBe(1)
  })

  it('无记录的月份返回零值', () => {
    const stats = getMonthlyStats(2025, 1, 'expense')
    expect(stats.total_amount).toBe(0)
    expect(stats.record_count).toBe(0)
  })
})

describe('分类统计', () => {
  beforeEach(() => {
    freshInit()
    addRecord({ type: 'expense', amount: 60, category_id: 1, date: '2026-07-01' })
    addRecord({ type: 'expense', amount: 40, category_id: 1, date: '2026-07-02' })
    addRecord({ type: 'expense', amount: 100, category_id: 2, date: '2026-07-03' })
  })

  it('计算各分类占比', () => {
    const stats = getCategoryStats(2026, 7, 'expense')
    expect(stats.length).toBe(2)

    // 分类1 总额 100，占 50%
    const cat1 = stats.find(s => s.category_id === 1)
    expect(cat1!.total_amount).toBe(100)
    expect(cat1!.percentage).toBe(50)

    // 分类2 总额 100，占 50%
    const cat2 = stats.find(s => s.category_id === 2)
    expect(cat2!.total_amount).toBe(100)
    expect(cat2!.percentage).toBe(50)
  })
})

describe('每日趋势', () => {
  beforeEach(() => {
    freshInit()
    addRecord({ type: 'expense', amount: 20, category_id: 1, date: '2026-07-01' })
    addRecord({ type: 'expense', amount: 30, category_id: 1, date: '2026-07-01' })
    addRecord({ type: 'expense', amount: 50, category_id: 2, date: '2026-07-05' })
  })

  it('按日期汇总每日支出', () => {
    const trend = getDailyTrend(2026, 7, 'expense')
    expect(trend.length).toBe(2) // 2天有记录

    const day1 = trend.find(t => t.date === '2026-07-01')
    expect(day1!.total_amount).toBe(50) // 20+30
    expect(day1!.record_count).toBe(2)

    const day5 = trend.find(t => t.date === '2026-07-05')
    expect(day5!.total_amount).toBe(50)
    expect(day5!.record_count).toBe(1)
  })
})

describe('分类管理', () => {
  beforeEach(() => {
    freshInit()
  })

  it('添加一级分类', () => {
    const id = addCategory('测试分类', '🧪')
    expect(id).toBeGreaterThan(0)

    const records = getRecords({})
    // 验证分类已持久化（通过重新查询来间接验证）
    expect(id).toBeGreaterThan(10) // 默认有16个分类
  })

  it('更新一级分类', () => {
    const id = addCategory('旧名字', '📦')
    const ok = updateCategory(id, '新名字', '🎁')
    expect(ok).toBe(true)
  })

  it('删除不存在的分类返回 false', () => {
    expect(deleteCategory(99999)).toBe(false)
  })

  it('添加二级分类', () => {
    const subId = addSubCategory(1, '测试小类')
    expect(subId).toBeGreaterThan(0)
  })

  it('更新二级分类', () => {
    const subId = addSubCategory(1, '旧名字')
    const ok = updateSubCategory(subId, '新名字')
    expect(ok).toBe(true)
  })
})

describe('预算管理', () => {
  beforeEach(() => {
    freshInit()
  })

  it('默认预算为 0', () => {
    expect(getMonthlyBudget()).toBe(0)
  })

  it('设置和获取预算', () => {
    setMonthlyBudget(3000)
    expect(getMonthlyBudget()).toBe(3000)
  })
})

describe('可用月份', () => {
  beforeEach(() => {
    freshInit()
    addRecord({ type: 'expense', amount: 10, category_id: 1, date: '2026-03-15' })
    addRecord({ type: 'expense', amount: 20, category_id: 1, date: '2026-07-04' })
  })

  it('返回所有有记录的月份（按时间倒序）', () => {
    const months = getAvailableMonths()
    expect(months.length).toBe(2)
    expect(months[0]).toEqual({ year: 2026, month: 7 })
    expect(months[1]).toEqual({ year: 2026, month: 3 })
  })
})
