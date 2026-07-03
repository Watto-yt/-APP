import path from 'path'
import fs from 'fs'
import { app } from 'electron'

// ==================== 类型定义 ====================

export interface CategoryRow {
  id: number
  name: string
  icon: string
  type: 'expense' | 'income'
  sort_order: number
}

export interface SubCategoryRow {
  id: number
  category_id: number
  name: string
  sort_order: number
}

export interface CategoryWithSubs extends CategoryRow {
  sub_categories: SubCategoryRow[]
}

export interface RecordRow {
  id: number
  type: 'expense' | 'income'
  amount: number
  category_id: number
  sub_category_id: number | null
  date: string
  note: string
  created_at: string
  updated_at: string
}

export interface RecordWithCategory extends RecordRow {
  category_name: string
  category_icon: string
  sub_category_name: string | null
}

export interface CreateRecordInput {
  type: 'expense' | 'income'
  amount: number
  category_id: number
  sub_category_id?: number | null
  date: string
  note?: string
}

export interface RecordFilter {
  type?: 'expense' | 'income'
  year?: number
  month?: number
  category_id?: number
  keyword?: string
  dateFrom?: string
  dateTo?: string
  amountMin?: number
  amountMax?: number
  page?: number
  pageSize?: number
}

export interface PaginatedResult<T> {
  data: T[]
  total: number
  page: number
  pageSize: number
}

// ==================== 数据存储 ====================

let dbPath: string
let dataFilePath: string

interface AppData {
  nextId: number
  categories: CategoryRow[]
  subCategories: SubCategoryRow[]
  records: RecordRow[]
  monthlyBudget: number // 月度预算，0 表示未设置
}

let appData: AppData

function now(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

function save(): void {
  try {
    fs.writeFileSync(dataFilePath, JSON.stringify(appData, null, 2), 'utf-8')
  } catch (err) {
    console.error('Failed to save data:', err)
  }
}

// ==================== 数据库初始化 ====================

export function initDatabase(): void {
  // 便携模式：数据保存在 APP 同目录下的 data 文件夹
  if (app.isPackaged) {
    // 生产环境：exe 所在目录
    dbPath = path.join(path.dirname(app.getPath('exe')), 'data')
  } else {
    // 开发环境：从 out/main/ 向上两级到项目根目录
    dbPath = path.join(__dirname, '..', '..', 'data')
  }
  // 确保目录存在
  if (!fs.existsSync(dbPath)) {
    fs.mkdirSync(dbPath, { recursive: true })
  }
  dataFilePath = path.join(dbPath, 'watt-data.json')

  if (fs.existsSync(dataFilePath)) {
    try {
      const raw = fs.readFileSync(dataFilePath, 'utf-8')
      appData = JSON.parse(raw)
      // 确保数据结构完整
      if (!appData.nextId) appData.nextId = 1
      if (!appData.categories) appData.categories = []
      if (!appData.subCategories) appData.subCategories = []
      if (!appData.records) appData.records = []
      if (appData.monthlyBudget === undefined) appData.monthlyBudget = 0
      // 迁移旧数据：没有 type 字段的记录默认为 expense
      let migrated = false
      appData.records.forEach(r => {
        if (!r.type) { r.type = 'expense'; migrated = true }
      })
      appData.categories.forEach(c => {
        if (!c.type) { c.type = 'expense'; migrated = true }
      })
      if (migrated) save()
    } catch (err) {
      console.error('Failed to load data, creating fresh:', err)
      createFreshData()
    }
  } else {
    createFreshData()
  }

  // 如果分类为空，初始化默认分类
  if (appData.categories.length === 0) {
    seedCategories()
  } else {
    // 确保收入分类存在（旧数据迁移）
    ensureIncomeCategoriesExist()
  }
}

function createFreshData(): void {
  appData = {
    nextId: 1,
    categories: [],
    subCategories: [],
    records: [],
    monthlyBudget: 0
  }
  save()
}

function seedCategories(): void {
  const expenseCategories: { name: string; icon: string; subs: string[] }[] = [
    {
      name: '餐饮饮食', icon: '🍽️',
      subs: ['早餐', '午餐', '晚餐', '零食饮料', '食材买菜', '外卖配送', '聚餐请客']
    },
    {
      name: '交通出行', icon: '🚗',
      subs: ['公交地铁', '出租车/网约车', '加油充电', '停车费', '火车/高铁', '飞机票', '汽车保养维修']
    },
    {
      name: '住房居家', icon: '🏠',
      subs: ['房租/房贷', '水费', '电费', '燃气费', '物业费', '宽带网费', '手机话费', '家具家电', '维修装修', '日用品']
    },
    {
      name: '购物消费', icon: '🛒',
      subs: ['服饰鞋包', '美妆护肤', '数码电子', '运动户外', '书籍文具', '礼品鲜花', '烟酒茶叶']
    },
    {
      name: '休闲娱乐', icon: '🎮',
      subs: ['游戏充值', '视频会员', '电影演出', '运动健身', '旅游度假', 'KTV/酒吧', '宠物开销']
    },
    {
      name: '医疗健康', icon: '💊',
      subs: ['挂号问诊', '药品购买', '体检检查', '牙科眼科', '保健品']
    },
    {
      name: '教育学习', icon: '📚',
      subs: ['学费培训', '考试报名', '书籍资料', '文具耗材']
    },
    {
      name: '人情往来', icon: '👨‍👩‍👧‍👦',
      subs: ['红包礼金', '孝敬父母', '恋爱约会', '亲子育儿', '慈善捐款']
    },
    {
      name: '金融保险', icon: '💰',
      subs: ['银行手续费', '保险保费', '投资亏损', '贷款利息']
    },
    {
      name: '其他支出', icon: '📌',
      subs: ['快递物流', '美容美发', '证件办理', '其他杂项']
    }
  ]

  const incomeCategories: { name: string; icon: string; subs: string[] }[] = [
    {
      name: '工资薪酬', icon: '💵',
      subs: ['基本工资', '绩效奖金', '加班补贴', '年终奖']
    },
    {
      name: '投资理财', icon: '📈',
      subs: ['股票收益', '基金收益', '利息收入', '房租收入', '分红']
    },
    {
      name: '副业兼职', icon: '🔧',
      subs: ['自由职业', '咨询服务', '稿费版税', '设计摄影']
    },
    {
      name: '红包转账', icon: '🧧',
      subs: ['微信红包', '支付宝红包', '银行转账', '礼金收入']
    },
    {
      name: '报销退款', icon: '↩️',
      subs: ['差旅报销', '购物退款', '医疗报销', '税费返还']
    },
    {
      name: '其他收入', icon: '💡',
      subs: ['二手卖出', '中奖', '兼职', '其他']
    }
  ]

  let catId = 1

  // 添加支出分类
  expenseCategories.forEach((cat, idx) => {
    appData.categories.push({
      id: catId,
      name: cat.name,
      icon: cat.icon,
      type: 'expense',
      sort_order: idx + 1
    })
    cat.subs.forEach((sub, subIdx) => {
      appData.subCategories.push({
        id: appData.subCategories.length + 1,
        category_id: catId,
        name: sub,
        sort_order: subIdx + 1
      })
    })
    catId++
  })

  // 添加收入分类
  incomeCategories.forEach((cat, idx) => {
    appData.categories.push({
      id: catId,
      name: cat.name,
      icon: cat.icon,
      type: 'income',
      sort_order: idx + 1
    })
    cat.subs.forEach((sub, subIdx) => {
      appData.subCategories.push({
        id: appData.subCategories.length + 1,
        category_id: catId,
        name: sub,
        sort_order: subIdx + 1
      })
    })
    catId++
  })

  save()
}

// ==================== 数据查询 API ====================

// 获取所有分类（含二级分类）
export function getCategories(): CategoryWithSubs[] {
  return appData.categories
    .sort((a, b) => a.sort_order - b.sort_order)
    .map(cat => ({
      ...cat,
      sub_categories: appData.subCategories
        .filter(sub => sub.category_id === cat.id)
        .sort((a, b) => a.sort_order - b.sort_order)
    }))
}

// 添加记录
export function addRecord(input: CreateRecordInput): number {
  const id = appData.nextId++
  const ts = now()
  const record: RecordRow = {
    id,
    type: input.type,
    amount: input.amount,
    category_id: input.category_id,
    sub_category_id: input.sub_category_id ?? null,
    date: input.date,
    note: input.note ?? '',
    created_at: ts,
    updated_at: ts
  }
  appData.records.push(record)
  save()
  return id
}

// 更新记录
export function updateRecord(id: number, input: CreateRecordInput): boolean {
  const idx = appData.records.findIndex(r => r.id === id)
  if (idx === -1) return false
  const record = appData.records[idx]
  record.type = input.type
  record.amount = input.amount
  record.category_id = input.category_id
  record.sub_category_id = input.sub_category_id ?? null
  record.date = input.date
  record.note = input.note ?? ''
  record.updated_at = now()
  save()
  return true
}

// 删除记录
export function deleteRecord(id: number): boolean {
  const idx = appData.records.findIndex(r => r.id === id)
  if (idx === -1) return false
  appData.records.splice(idx, 1)
  save()
  return true
}

// 查询记录列表（带筛选+分页）
export function getRecords(filter: RecordFilter = {}): PaginatedResult<RecordWithCategory> {
  const { type, year, month, category_id, keyword, dateFrom, dateTo, amountMin, amountMax, page = 1, pageSize = 20 } = filter

  let filtered = [...appData.records]

  // 按类型筛选
  if (type) {
    filtered = filtered.filter(r => r.type === type)
  }

  // 按月份筛选
  if (year !== undefined) {
    filtered = filtered.filter(r => {
      const [ry] = r.date.split('-')
      return parseInt(ry) === year
    })
  }
  if (month !== undefined) {
    filtered = filtered.filter(r => {
      const [, rm] = r.date.split('-')
      return parseInt(rm) === month
    })
  }

  // 按日期范围筛选
  if (dateFrom) {
    filtered = filtered.filter(r => r.date >= dateFrom)
  }
  if (dateTo) {
    filtered = filtered.filter(r => r.date <= dateTo)
  }

  // 按金额范围筛选
  if (amountMin !== undefined) {
    filtered = filtered.filter(r => r.amount >= amountMin)
  }
  if (amountMax !== undefined) {
    filtered = filtered.filter(r => r.amount <= amountMax)
  }

  // 按分类筛选
  if (category_id !== undefined) {
    filtered = filtered.filter(r => r.category_id === category_id)
  }

  // 关键词搜索
  if (keyword) {
    const kw = keyword.toLowerCase()
    filtered = filtered.filter(r => {
      const cat = appData.categories.find(c => c.id === r.category_id)
      const sub = r.sub_category_id ? appData.subCategories.find(s => s.id === r.sub_category_id) : null
      return (
        r.note.toLowerCase().includes(kw) ||
        (cat?.name ?? '').toLowerCase().includes(kw) ||
        (sub?.name ?? '').toLowerCase().includes(kw)
      )
    })
  }

  // 排序（日期降序，创建时间降序）
  filtered.sort((a, b) => {
    const dateCmp = b.date.localeCompare(a.date)
    if (dateCmp !== 0) return dateCmp
    return b.created_at.localeCompare(a.created_at)
  })

  const total = filtered.length
  const offset = (page - 1) * pageSize
  const paged = filtered.slice(offset, offset + pageSize)

  // 填充分类信息
  const data = paged.map(r => {
    const cat = appData.categories.find(c => c.id === r.category_id)
    const sub = r.sub_category_id ? appData.subCategories.find(s => s.id === r.sub_category_id) : null
    return {
      ...r,
      category_name: cat?.name ?? '未知',
      category_icon: cat?.icon ?? '📌',
      sub_category_name: sub?.name ?? null
    }
  })

  return { data, total, page, pageSize }
}

// 根据ID获取单条记录
export function getRecordById(id: number): RecordWithCategory | null {
  const r = appData.records.find(r => r.id === id)
  if (!r) return null
  const cat = appData.categories.find(c => c.id === r.category_id)
  const sub = r.sub_category_id ? appData.subCategories.find(s => s.id === r.sub_category_id) : null
  return {
    ...r,
    category_name: cat?.name ?? '未知',
    category_icon: cat?.icon ?? '📌',
    sub_category_name: sub?.name ?? null
  }
}

// 月度统计
export function getMonthlyStats(year: number, month: number, type?: 'expense' | 'income'): {
  total_amount: number
  record_count: number
  days_with_records: number
} {
  let records = appData.records.filter(r => {
    const [ry, rm] = r.date.split('-')
    return parseInt(ry) === year && parseInt(rm) === month
  })
  if (type) {
    records = records.filter(r => r.type === type)
  }

  const total_amount = records.reduce((sum, r) => sum + r.amount, 0)
  const record_count = records.length
  const days = new Set(records.map(r => r.date))
  const days_with_records = days.size

  return { total_amount, record_count, days_with_records }
}

// 分类统计（支持按类型筛选）
export function getCategoryStats(year: number, month: number, type?: 'expense' | 'income'): {
  category_id: number
  category_name: string
  category_icon: string
  total_amount: number
  record_count: number
  percentage: number
}[] {
  let records = appData.records.filter(r => {
    const [ry, rm] = r.date.split('-')
    return parseInt(ry) === year && parseInt(rm) === month
  })
  if (type) {
    records = records.filter(r => r.type === type)
  }

  const categoryMap = new Map<number, { total_amount: number; record_count: number }>()
  records.forEach(r => {
    const entry = categoryMap.get(r.category_id) || { total_amount: 0, record_count: 0 }
    entry.total_amount += r.amount
    entry.record_count++
    categoryMap.set(r.category_id, entry)
  })

  const grandTotal = records.reduce((sum, r) => sum + r.amount, 0)

  const result = Array.from(categoryMap.entries()).map(([category_id, data]) => {
    const cat = appData.categories.find(c => c.id === category_id)
    return {
      category_id,
      category_name: cat?.name ?? '未知',
      category_icon: cat?.icon ?? '📌',
      total_amount: Math.round(data.total_amount * 100) / 100,
      record_count: data.record_count,
      percentage: grandTotal > 0 ? Math.round((data.total_amount / grandTotal) * 10000) / 100 : 0
    }
  })

  result.sort((a, b) => b.total_amount - a.total_amount)
  return result
}

// 每日趋势（支持按类型筛选）
export function getDailyTrend(year: number, month: number, type?: 'expense' | 'income'): {
  date: string
  total_amount: number
  record_count: number
}[] {
  let records = appData.records.filter(r => {
    const [ry, rm] = r.date.split('-')
    return parseInt(ry) === year && parseInt(rm) === month
  })
  if (type) {
    records = records.filter(r => r.type === type)
  }

  const dailyMap = new Map<string, { total_amount: number; record_count: number }>()
  records.forEach(r => {
    const entry = dailyMap.get(r.date) || { total_amount: 0, record_count: 0 }
    entry.total_amount += r.amount
    entry.record_count++
    dailyMap.set(r.date, entry)
  })

  return Array.from(dailyMap.entries())
    .map(([date, data]) => ({
      date,
      total_amount: Math.round(data.total_amount * 100) / 100,
      record_count: data.record_count
    }))
    .sort((a, b) => a.date.localeCompare(b.date))
}

// 获取所有有记录的年份和月份
export function getAvailableMonths(): { year: number; month: number }[] {
  const monthSet = new Set<string>()
  appData.records.forEach(r => {
    const [y, m] = r.date.split('-')
    monthSet.add(`${y}-${m}`)
  })

  return Array.from(monthSet)
    .map(s => {
      const [year, month] = s.split('-')
      return { year: parseInt(year), month: parseInt(month) }
    })
    .sort((a, b) => b.year - a.year || b.month - a.month)
}

// 确保旧数据迁移时也加入收入分类
function ensureIncomeCategoriesExist(): void {
  const hasIncome = appData.categories.some(c => c.type === 'income')
  if (hasIncome) return

  const incomeCategories: { name: string; icon: string; subs: string[] }[] = [
    { name: '工资薪酬', icon: '💵', subs: ['基本工资', '绩效奖金', '加班补贴', '年终奖'] },
    { name: '投资理财', icon: '📈', subs: ['股票收益', '基金收益', '利息收入', '房租收入', '分红'] },
    { name: '副业兼职', icon: '🔧', subs: ['自由职业', '咨询服务', '稿费版税', '设计摄影'] },
    { name: '红包转账', icon: '🧧', subs: ['微信红包', '支付宝红包', '银行转账', '礼金收入'] },
    { name: '报销退款', icon: '↩️', subs: ['差旅报销', '购物退款', '医疗报销', '税费返还'] },
    { name: '其他收入', icon: '💡', subs: ['二手卖出', '中奖', '兼职', '其他'] }
  ]

  const maxSort = appData.categories.reduce((max, c) => Math.max(max, c.sort_order), 0)
  const maxId = Math.max(...appData.categories.map(c => c.id), 0)

  incomeCategories.forEach((cat, idx) => {
    const catId = maxId + idx + 1
    appData.categories.push({ id: catId, name: cat.name, icon: cat.icon, type: 'income', sort_order: maxSort + idx + 1 })
    cat.subs.forEach((sub, subIdx) => {
      appData.subCategories.push({ id: appData.subCategories.length + 1, category_id: catId, name: sub, sort_order: subIdx + 1 })
    })
  })
  save()
}

// ==================== 分类管理 API ====================

// 添加一级分类
export function addCategory(name: string, icon: string): number {
  const maxSort = appData.categories.reduce((max, c) => Math.max(max, c.sort_order), 0)
  const id = Math.max(...appData.categories.map(c => c.id), 0) + 1
  appData.categories.push({ id, name, icon, sort_order: maxSort + 1 })
  save()
  return id
}

// 更新一级分类
export function updateCategory(id: number, name: string, icon: string): boolean {
  const cat = appData.categories.find(c => c.id === id)
  if (!cat) return false
  cat.name = name
  cat.icon = icon
  save()
  return true
}

// 删除一级分类（同时删除其二级分类，并将相关记录设为"未分类"）
export function deleteCategory(id: number): boolean {
  const idx = appData.categories.findIndex(c => c.id === id)
  if (idx === -1) return false
  appData.categories.splice(idx, 1)
  // 删除关联的二级分类
  const subIds = appData.subCategories.filter(s => s.category_id === id).map(s => s.id)
  appData.subCategories = appData.subCategories.filter(s => s.category_id !== id)
  // 将关联记录的分类清空
  appData.records.forEach(r => {
    if (r.category_id === id) {
      r.category_id = 0 // 0 表示"未分类"
      r.sub_category_id = null
    }
    if (r.sub_category_id && subIds.includes(r.sub_category_id)) {
      r.sub_category_id = null
    }
  })
  save()
  return true
}

// 添加二级分类
export function addSubCategory(categoryId: number, name: string): number {
  const maxSort = appData.subCategories
    .filter(s => s.category_id === categoryId)
    .reduce((max, s) => Math.max(max, s.sort_order), 0)
  const id = Math.max(...appData.subCategories.map(s => s.id), 0) + 1
  appData.subCategories.push({ id, category_id: categoryId, name, sort_order: maxSort + 1 })
  save()
  return id
}

// 更新二级分类
export function updateSubCategory(id: number, name: string): boolean {
  const sub = appData.subCategories.find(s => s.id === id)
  if (!sub) return false
  sub.name = name
  save()
  return true
}

// 删除二级分类
export function deleteSubCategory(id: number): boolean {
  const idx = appData.subCategories.findIndex(s => s.id === id)
  if (idx === -1) return false
  appData.subCategories.splice(idx, 1)
  // 将关联记录的子分类清空
  appData.records.forEach(r => {
    if (r.sub_category_id === id) r.sub_category_id = null
  })
  save()
  return true
}

// ==================== 预算管理 API ====================

export function getMonthlyBudget(): number {
  return appData.monthlyBudget ?? 0
}

export function setMonthlyBudget(amount: number): void {
  appData.monthlyBudget = amount
  save()
}
