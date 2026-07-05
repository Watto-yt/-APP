/**
 * ============================================================
 * 瓦特记账 — 数据持久化核心层
 * ============================================================
 *
 * 【文件职责】
 * 本文件是瓦特记账的数据中枢，负责所有数据的增删改查、统计分析、
 * 分类管理和月度预算功能。数据以 JSON 文件格式存储在用户本地电脑上。
 *
 * 【数据存储架构】
 * 所有数据存储在单个 JSON 文件 `watt-data.json` 中，结构如下：
 *   - nextId:       自增ID计数器，每新增一条记录就 +1
 *   - categories:   一级分类列表（如"餐饮饮食"、"交通出行"等）
 *   - subCategories: 二级分类列表（如"早餐"、"午餐"等）
 *   - records:      所有记账记录（支出 + 收入）
 *   - monthlyBudget: 月度预算金额（0 表示未设置预算）
 *
 * 【文件路径规则】
 * - 开发环境（npm run dev）：项目根目录/data/watt-data.json
 * - 生产环境（打包后exe）：exe同级目录/data/watt-data.json（便携模式）
 *
 * 【依赖关系】
 * 本文件运行在 Electron 主进程（Node.js 环境），可以访问文件系统。
 * 渲染进程（React 前端）通过 IPC 通信间接调用这里的函数。
 * 详见 src/main/index.ts（IPC 注册）和 src/preload/index.ts（安全桥接）。
 *
 * @module database
 */

import path from 'path'
import fs from 'fs'
import { app } from 'electron'

// ==================== 类型定义 ====================

/**
 * 一级分类（大类）
 * 例如：餐饮饮食(id=1, icon='🍽️', type='expense')
 * type 字段区分支出(expense)和收入(income)分类
 * sort_order 决定分类在界面中的显示顺序（数值越小越靠前）
 */
export interface CategoryRow {
  id: number
  name: string
  icon: string
  type: 'expense' | 'income'
  sort_order: number
}

/**
 * 二级分类（小类）
 * 通过 category_id 外键关联到一级分类
 * 例如：早餐(id=1, category_id=1 指向"餐饮饮食", name='早餐')
 */
export interface SubCategoryRow {
  id: number
  category_id: number
  name: string
  sort_order: number
}

/**
 * 聚合类型：一级分类 + 其下所有二级分类
 * 用于前端分类选择器（级联选择）和分类管理页面
 */
export interface CategoryWithSubs extends CategoryRow {
  sub_categories: SubCategoryRow[]
}

/**
 * 记账记录（数据库原始格式）
 * 每条记录代表一笔支出或收入
 * - date 格式为 "YYYY-MM-DD"（如 "2026-07-05"）
 * - created_at / updated_at 格式为 "YYYY-MM-DD HH:mm:ss"
 * - sub_category_id 可为 null（只选了一级分类时）
 * - amount 单位为人民币元，支持小数
 */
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

/**
 * 记账记录（"富"版本 — 附加了分类名称和图标的展示用格式）
 * 在 RecordRow 基础上 JOIN 了分类表，把 category_id 替换为人类可读的名称和图标
 * 前端展示时使用此类型，无需再查询分类表
 */
export interface RecordWithCategory extends RecordRow {
  category_name: string
  category_icon: string
  sub_category_name: string | null
}

/**
 * 创建/更新记录时的输入参数
 * 与 RecordRow 的区别：
 * - 不含 id（创建时自动分配）
 * - 不含 created_at / updated_at（系统自动填充）
 * - sub_category_id 和 note 为可选字段
 */
export interface CreateRecordInput {
  type: 'expense' | 'income'
  amount: number
  category_id: number
  sub_category_id?: number | null
  date: string
  note?: string
}

/**
 * 记录查询条件（所有字段均为可选，组合使用实现各种筛选场景）
 * 支持的筛选维度：
 * - type:       按收支类型筛选
 * - year/month: 按年月筛选
 * - category_id: 按一级分类筛选
 * - dateFrom/dateTo: 按日期范围筛选
 * - amountMin/amountMax: 按金额区间筛选
 * - keyword:    模糊搜索（匹配备注、分类名、二级分类名）
 * - page/pageSize: 分页控制
 */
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

/**
 * 分页查询结果（泛型）
 * - data: 当前页的数据数组
 * - total: 满足筛选条件的总记录数（用于计算总页数）
 * - page: 当前页码
 * - pageSize: 每页条数
 */
export interface PaginatedResult<T> {
  data: T[]
  total: number
  page: number
  pageSize: number
}

// ==================== 数据存储 ====================

// 数据目录路径（指向 data/ 文件夹）
let dbPath: string
// 数据文件完整路径（指向 data/watt-data.json）
let dataFilePath: string

/**
 * 应用数据的顶层结构
 * 这就是 watt-data.json 文件中存储的完整数据结构
 */
interface AppData {
  nextId: number          // 自增ID，每次新增记录/分类时 +1，保证全局唯一
  categories: CategoryRow[]     // 所有一级分类
  subCategories: SubCategoryRow[] // 所有二级分类
  records: RecordRow[]          // 所有记账记录
  monthlyBudget: number         // 月度预算，0 表示"未设置"（不是"预算为0元"）
}

// 内存中的全局数据对象，所有操作都直接读写它
// 修改后需调用 save() 持久化到磁盘
let appData: AppData

/**
 * 获取当前时间戳字符串
 *
 * 格式：YYYY-MM-DD HH:mm:ss（如 "2026-07-05 14:30:00"）
 *
 * 【技术细节】
 * - getMonth() 返回值是 0-11（0=一月），所以需要 +1 才是真实月份
 * - padStart(2, '0') 的作用是补零：
 *   例如 5 变成 "05"，12 保持 "12"，确保始终是 2 位数字
 * - 用于填充 RecordRow 的 created_at 和 updated_at 字段
 *
 * @returns 格式化后的时间字符串
 */
function now(): string {
  const d = new Date()
  // 补零函数：把 1 位数补成 2 位（如 3 → "03"）
  const pad = (n: number) => String(n).padStart(2, '0')
  // getMonth()+1：JS 的 getMonth() 返回 0-11，+1 后才是真实月份（1-12）
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

/**
 * 将当前内存数据持久化写入磁盘
 *
 * 【副作用】写入文件系统，覆盖 watt-data.json
 * 【格式】JSON.stringify 的第2个参数 null 表示不过滤字段，
 *         第3个参数 2 表示缩进2个空格，让 JSON 文件对人类可读
 *
 * ⚠️ 任何修改数据的操作（增/删/改）完成后都必须调用此函数，
 *    否则数据会在 APP 重启后丢失
 */
function save(): void {
  try {
    fs.writeFileSync(dataFilePath, JSON.stringify(appData, null, 2), 'utf-8')
  } catch (err) {
    console.error('Failed to save data:', err)
  }
}

// ==================== 数据库初始化 ====================

/**
 * 初始化数据库 —— APP 启动时最先调用的函数
 *
 * 【启动流程（按顺序执行）】
 * 1. 确定数据目录路径：
 *    - 生产环境（打包后）：exe 同级目录下的 data/ 文件夹（便携模式，方便用户直接拷贝整个文件夹迁移数据）
 *    - 开发环境（npm run dev）：项目根目录下的 data/ 文件夹
 * 2. 如果 data/ 目录不存在，自动创建（recursive: true 确保父目录也一并创建）
 * 3. 检查 watt-data.json 文件是否存在：
 *    - 存在 → 读取并解析 JSON
 *    - 不存在 → 调用 createFreshData() 创建空数据结构
 * 4. 数据完整性检查与容错：
 *    - 如果 JSON 中缺少某些字段（如旧版本升级导致的），自动补充默认值
 *    - 如果 JSON 格式损坏（解析失败），自动重建空数据（不丢失旧文件的备份需要手动处理）
 * 5. 数据迁移：
 *    - 旧版本可能没有 type 字段，自动补为 'expense'
 *    - 旧版本可能没有收入分类，自动补充
 * 6. 初始化分类种子数据：
 *    - 如果分类列表为空（全新安装），写入 10 个支出大类 + 6 个收入大类的默认分类
 *    - 如果已有分类但缺少收入分类（旧数据迁移），补充收入分类
 *
 * 【副作用】初始化全局变量 appData 和文件路径；可能创建目录和文件
 *
 * @example
 * // 在 app.whenReady() 中调用
 * initDatabase()
 */
export function initDatabase(): void {
  // --- 第1步：确定数据存储路径 ---
  // 便携模式：数据保存在 APP 同目录下的 data 文件夹
  if (app.isPackaged) {
    // 生产环境：exe 所在目录
    // 例如：C:\Program Files\瓦特记账\data\
    dbPath = path.join(path.dirname(app.getPath('exe')), 'data')
  } else {
    // 开发环境：从编译输出目录 out/main/ 向上两级回到项目根目录
    // __dirname 在开发时是 out/main/，.. 到 out/，再 .. 到项目根
    dbPath = path.join(__dirname, '..', '..', 'data')
  }

  // --- 第2步：确保目录存在 ---
  // recursive: true 表示如果父目录也不存在，会一并创建（类似 mkdir -p）
  if (!fs.existsSync(dbPath)) {
    fs.mkdirSync(dbPath, { recursive: true })
  }

  // 组合出完整的数据文件路径：data/watt-data.json
  dataFilePath = path.join(dbPath, 'watt-data.json')

  // --- 第3步：加载已有数据或创建新数据 ---
  if (fs.existsSync(dataFilePath)) {
    try {
      const raw = fs.readFileSync(dataFilePath, 'utf-8')
      appData = JSON.parse(raw)

      // --- 第4步：数据结构完整性检查 ---
      // 如果 JSON 文件中缺少某个字段（如旧版本升级），自动补充默认值
      if (!appData.nextId) appData.nextId = 1
      if (!appData.categories) appData.categories = []
      if (!appData.subCategories) appData.subCategories = []
      if (!appData.records) appData.records = []
      // 注意：用 undefined 判断而非 !monthlyBudget，
      // 因为 monthlyBudget 如果是 0 是有意义的值（"设为0元"），而这里是 "未设置" 的初始化
      if (appData.monthlyBudget === undefined) appData.monthlyBudget = 0

      // --- 第5步：旧数据迁移 ---
      // 早期版本没有 type 字段，所有记录都被视为支出
      let migrated = false
      appData.records.forEach(r => {
        if (!r.type) { r.type = 'expense'; migrated = true }
      })
      appData.categories.forEach(c => {
        if (!c.type) { c.type = 'expense'; migrated = true }
      })
      if (migrated) save() // 迁移后保存，下次启动就不需要再迁移了
    } catch (err) {
      // JSON 文件损坏或格式错误 → 放弃旧数据，创建全新的空数据
      console.error('Failed to load data, creating fresh:', err)
      createFreshData()
    }
  } else {
    // 首次启动，数据文件不存在
    createFreshData()
  }

  // --- 第6步：初始化默认分类 ---
  if (appData.categories.length === 0) {
    // 分类列表为空 → 全新安装，写入种子数据
    seedCategories()
  } else {
    // 已有分类但可能缺少收入分类 → 旧数据迁移时补充
    ensureIncomeCategoriesExist()
  }
}

/**
 * 创建全新的空数据结构
 *
 * - nextId 从 1 开始（第一个创建的记录 ID 就是 1）
 * - 分类和记录都初始化为空数组
 * - 月度预算初始为 0，表示"未设置"
 *
 * 【副作用】覆盖内存中的 appData，并写入磁盘
 */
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

/**
 * 写入默认种子数据（首次安装时调用）
 *
 * 【设计说明】
 * 根据 CLAUDE.md 中产品方确认的二级分类体系，生成：
 * - 10 个支出大类（餐饮饮食、交通出行...）
 * - 6 个收入大类（工资薪酬、投资理财...）
 * - 共 16 个大类，约 76 个小类
 *
 * 每个大类下的二级分类按 sort_order 排序，
 * 与 CLAUDE.md 中的表格顺序一致。
 *
 * 【副作用】向 appData 写入分类数据，调用 save() 持久化
 */
function seedCategories(): void {
  // 支出分类定义（10个大类，含各自的二级小类）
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

  // 收入分类定义（6个大类，含各自的二级小类）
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

  // ID 计数器，支出分类和收入分类共用，保证全局唯一
  let catId = 1

  // --- 写入支出分类（10个大类 + 各自的二级小类）---
  expenseCategories.forEach((cat, idx) => {
    // 一级分类：ID 递增，sort_order 从 1 开始
    appData.categories.push({
      id: catId,
      name: cat.name,
      icon: cat.icon,
      type: 'expense',
      sort_order: idx + 1
    })
    // 二级分类：ID 用 subCategories.length + 1 保证唯一（因为每次 push 后长度 +1）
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

  // --- 写入收入分类（6个大类 + 各自的二级小类）---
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
// 以下函数提供数据的增删改查和统计分析功能
// 所有查询都直接从内存 appData 对象读取（并发安全由 Node.js 单线程模型保证）

/**
 * 获取所有分类（一级分类 + 各自包含的二级分类）
 *
 * 返回格式：每个一级分类对象中包含 sub_categories 数组，
 * 方便前端做级联选择（如 Ant Design 的 Cascader 组件）
 *
 * @returns 按 sort_order 升序排列的分类列表（带二级分类）
 *
 * @example
 * // 返回示例
 * [
 *   {
 *     id: 1, name: '餐饮饮食', icon: '🍽️', type: 'expense', sort_order: 1,
 *     sub_categories: [
 *       { id: 1, category_id: 1, name: '早餐', sort_order: 1 },
 *       { id: 2, category_id: 1, name: '午餐', sort_order: 2 },
 *     ]
 *   },
 *   ...
 * ]
 */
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

/**
 * 添加一条记账记录
 *
 * @param input - 记录数据（不含 id、created_at、updated_at，这些由系统自动填充）
 * @returns 新创建记录的 ID
 *
 * 【副作用】修改 appData（nextId 递增、records 数组新增），调用 save() 写入磁盘
 *
 * @example
 * const newId = addRecord({
 *   type: 'expense',
 *   amount: 35.5,
 *   category_id: 1,
 *   sub_category_id: 3,
 *   date: '2026-07-05',
 *   note: '午餐外卖'
 * })
 */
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

/**
 * 更新一条已有记录
 *
 * @param id - 要更新的记录 ID
 * @param input - 新的记录数据
 * @returns true 表示更新成功，false 表示未找到该 ID 的记录
 *
 * 【副作用】修改 records 数组中对应记录，自动更新 updated_at 时间戳，调用 save()
 */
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

/**
 * 删除一条记录
 *
 * @param id - 要删除的记录 ID
 * @returns true 表示删除成功，false 表示未找到
 *
 * 【副作用】从 records 数组中移除该记录，调用 save()
 */
export function deleteRecord(id: number): boolean {
  const idx = appData.records.findIndex(r => r.id === id)
  if (idx === -1) return false
  appData.records.splice(idx, 1)
  save()
  return true
}

/**
 * 查询记录列表 —— 带多条件筛选 + 分页 + 分类信息填充
 *
 * 这是项目中最核心的查询函数，前端 90% 的数据展示都依赖它。
 *
 * 【筛选管道（按顺序执行，8种 filter 条件可选组合）】
 * 1. type 筛选         — 只查支出或只查收入
 * 2. year + month 筛选 — 按年月过滤（year 和 month 独立判断）
 * 3. dateFrom/dateTo 筛选 — 按日期范围过滤
 * 4. amountMin/amountMax 筛选 — 按金额区间过滤
 * 5. category_id 筛选  — 只查某一分类下的记录
 * 6. keyword 模糊搜索  — 匹配备注 + 一级分类名 + 二级分类名（不区分大小写）
 *
 * 之所以按这个顺序，是从粗到细逐步缩小数据集：
 * 先过滤大范围（类型/年月），再过滤精确条件（金额/分类），
 * 关键词搜索放在最后（因为需要查分类表，最耗时）。
 *
 * 【排序规则】
 * 按日期降序（最新的在前），同一天的按创建时间降序（后创建的在前）
 *
 * 【分页】
 * 先算 total（满足条件的总条数），再 slice 出当前页数据
 *
 * 【分类信息填充（Category Enrichment）】
 * 原始 RecordRow 只存 category_id 和 sub_category_id，
 * 这里 JOIN 分类表，把 ID 替换为人类可读的分类名和图标，
 * 返回 RecordWithCategory（"富"版本记录），前端直接展示无需再查。
 *
 * @param filter - 筛选条件（所有字段可选，不传则返回全部记录）
 * @returns 分页结果，含 data（记录数组）、total（总条数）、page、pageSize
 *
 * @example
 * // 查询 2026年7月的餐饮支出，第一页
 * getRecords({ type: 'expense', year: 2026, month: 7, category_id: 1, page: 1, pageSize: 20 })
 */
export function getRecords(filter: RecordFilter = {}): PaginatedResult<RecordWithCategory> {
  // 解构筛选条件，设置默认值
  const { type, year, month, category_id, keyword, dateFrom, dateTo, amountMin, amountMax, page = 1, pageSize = 20 } = filter

  // 浅拷贝一份记录数组，后续所有筛选都在这个副本上进行（不修改原数组）
  let filtered = [...appData.records]

  // --- 第1步：按收/支类型筛选 ---
  if (type) {
    filtered = filtered.filter(r => r.type === type)
  }

  // --- 第2步：按年份 + 月份筛选 ---
  // 日期格式为 "YYYY-MM-DD"，split('-') 后取 [0]=年份, [1]=月份
  // year 和 month 独立判断，可以只按年、只按月、或年月组合
  if (year !== undefined) {
    filtered = filtered.filter(r => {
      const [ry] = r.date.split('-')  // 提取年份部分
      return parseInt(ry) === year
    })
  }
  if (month !== undefined) {
    filtered = filtered.filter(r => {
      const [, rm] = r.date.split('-')  // 提取月份部分（跳过年份）
      return parseInt(rm) === month
    })
  }

  // --- 第3步：按日期范围筛选 ---
  // 字符串比较即可，因为格式 "YYYY-MM-DD" 保证了字典序 = 时间序
  if (dateFrom) {
    filtered = filtered.filter(r => r.date >= dateFrom)
  }
  if (dateTo) {
    filtered = filtered.filter(r => r.date <= dateTo)
  }

  // --- 第4步：按金额范围筛选 ---
  if (amountMin !== undefined) {
    filtered = filtered.filter(r => r.amount >= amountMin)
  }
  if (amountMax !== undefined) {
    filtered = filtered.filter(r => r.amount <= amountMax)
  }

  // --- 第5步：按一级分类筛选 ---
  if (category_id !== undefined) {
    filtered = filtered.filter(r => r.category_id === category_id)
  }

  // --- 第6步：关键词模糊搜索 ---
  // 搜索范围：记录的备注 + 所属一级分类名 + 所属二级分类名
  // 全部转为小写比较，实现不区分大小写的搜索
  if (keyword) {
    const kw = keyword.toLowerCase()
    filtered = filtered.filter(r => {
      // 查找记录对应的分类信息（用于分类名搜索）
      const cat = appData.categories.find(c => c.id === r.category_id)
      const sub = r.sub_category_id ? appData.subCategories.find(s => s.id === r.sub_category_id) : null
      return (
        r.note.toLowerCase().includes(kw) ||
        (cat?.name ?? '').toLowerCase().includes(kw) ||
        (sub?.name ?? '').toLowerCase().includes(kw)
      )
    })
  }

  // --- 排序：日期降序 → 同一天按创建时间降序 ---
  // localeCompare 适合中文环境下的字符串比较
  filtered.sort((a, b) => {
    const dateCmp = b.date.localeCompare(a.date)    // 先按日期排（降序）
    if (dateCmp !== 0) return dateCmp
    return b.created_at.localeCompare(a.created_at)  // 日期相同再按创建时间排（降序）
  })

  // --- 分页切片 ---
  const total = filtered.length                     // 满足条件的总条数（前端用于计算总页数）
  const offset = (page - 1) * pageSize              // 起始索引（第1页 offset=0）
  const paged = filtered.slice(offset, offset + pageSize)  // 截取当前页

  // --- 分类信息填充（ID → 名称 + 图标）---
  // 把 category_id 和 sub_category_id 替换为人类可读的名称和图标
  const data = paged.map(r => {
    const cat = appData.categories.find(c => c.id === r.category_id)
    const sub = r.sub_category_id ? appData.subCategories.find(s => s.id === r.sub_category_id) : null
    return {
      ...r,
      category_name: cat?.name ?? '未知',       // 如果分类已被删除，兜底显示"未知"
      category_icon: cat?.icon ?? '📌',
      sub_category_name: sub?.name ?? null       // 未选二级分类时为 null
    }
  })

  return { data, total, page, pageSize }
}

/**
 * 根据 ID 获取单条记录（含分类信息）
 *
 * @param id - 记录 ID
 * @returns 带分类名称的记录对象，找不到返回 null
 */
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

/**
 * 月度汇总统计（首页概览卡片使用）
 *
 * @param year - 年份（如 2026）
 * @param month - 月份（1-12）
 * @param type - 可选，'expense' 只统计支出，'income' 只统计收入，不传则统计全部
 * @returns 总金额、记录条数、有记录的天数
 *
 * 【技术细节】days_with_records 的计算：
 * 用 Set 去重日期，因为多条记录可能在同一天，Set.size 就是"有记录的独立天数"
 *
 * @example
 * getMonthlyStats(2026, 7, 'expense')
 * // => { total_amount: 3520.5, record_count: 45, days_with_records: 28 }
 */
export function getMonthlyStats(year: number, month: number, type?: 'expense' | 'income'): {
  total_amount: number
  record_count: number
  days_with_records: number
} {
  // 筛选指定年月的记录
  let records = appData.records.filter(r => {
    const [ry, rm] = r.date.split('-')
    return parseInt(ry) === year && parseInt(rm) === month
  })
  // 按类型进一步筛选
  if (type) {
    records = records.filter(r => r.type === type)
  }

  const total_amount = records.reduce((sum, r) => sum + r.amount, 0)  // 累加金额
  const record_count = records.length                                  // 记录条数
  // Set 自动去重：同一天多条记录只算 1 天
  const days = new Set(records.map(r => r.date))
  const days_with_records = days.size

  return { total_amount, record_count, days_with_records }
}

/**
 * 分类占比统计（饼图使用）
 *
 * 【核心算法：Map-Reduce 聚合模式】
 *
 * 第1步（Map阶段）：遍历指定月份的所有记录，
 *   以 category_id 为 key 建立 Map，累加每个分类的金额和记录数。
 *   这就是"分组聚合"——把散落的记录按分类分组，每组算总和。
 *
 * 第2步（Reduce阶段）：把 Map 转为数组，计算每个分类的：
 *   - total_amount: 该分类总金额（精确到分，Math.round(a*100)/100 保留2位小数）
 *   - record_count: 该分类记录条数
 *   - percentage: 占比百分比（同样精确到2位小数，乘以10000再除以100）
 *     注意：percentage 字段是数值（如 35.5 表示 35.5%），前端自己拼接 % 符号
 *
 * 【浮点精度处理】
 * JavaScript 的浮点数（如 0.1 + 0.2 = 0.30000000000000004）会导致金额计算
 * 出现微小误差。用 Math.round(x * 100) / 100 将结果精确到"分"（小数点后2位），
 * 避免显示 "35.5000000001" 这种异常值。
 *
 * @param year - 年份
 * @param month - 月份
 * @param type - 可选，筛选支出或收入
 * @returns 按金额降序排列的分类统计列表，含占比信息
 *
 * @example
 * getCategoryStats(2026, 7, 'expense')
 * // => [
 * //   { category_id: 1, category_name: '餐饮饮食', category_icon: '🍽️',
 * //     total_amount: 1500.5, record_count: 30, percentage: 42.5 },
 * //   { category_id: 2, category_name: '交通出行', category_icon: '🚗',
 * //     total_amount: 800, record_count: 12, percentage: 22.7 },
 * //   ...
 * // ]
 */
export function getCategoryStats(year: number, month: number, type?: 'expense' | 'income'): {
  category_id: number
  category_name: string
  category_icon: string
  total_amount: number
  record_count: number
  percentage: number
}[] {
  // 筛选指定年月的记录
  let records = appData.records.filter(r => {
    const [ry, rm] = r.date.split('-')
    return parseInt(ry) === year && parseInt(rm) === month
  })
  if (type) {
    records = records.filter(r => r.type === type)
  }

  // --- Map 阶段：按 category_id 分组聚合 ---
  // Map<category_id, {总金额, 记录数}>
  const categoryMap = new Map<number, { total_amount: number; record_count: number }>()
  records.forEach(r => {
    // 如果该分类还没有条目，初始化为 0
    const entry = categoryMap.get(r.category_id) || { total_amount: 0, record_count: 0 }
    entry.total_amount += r.amount
    entry.record_count++
    categoryMap.set(r.category_id, entry)
  })

  // 计算该月所有记录的总金额（用于算百分比分母）
  const grandTotal = records.reduce((sum, r) => sum + r.amount, 0)

  // --- Reduce 阶段：Map → 数组，附加分类名称和占比 ---
  const result = Array.from(categoryMap.entries()).map(([category_id, data]) => {
    const cat = appData.categories.find(c => c.id === category_id)
    return {
      category_id,
      category_name: cat?.name ?? '未知',
      category_icon: cat?.icon ?? '📌',
      // Math.round(...*100)/100：精确到小数点后2位（"分"），避免浮点误差
      total_amount: Math.round(data.total_amount * 100) / 100,
      record_count: data.record_count,
      // 百分比精确到2位小数：先乘10000再除以100
      // 例如 0.4253 → Math.round(4253) → 42.53
      percentage: grandTotal > 0 ? Math.round((data.total_amount / grandTotal) * 10000) / 100 : 0
    }
  })

  // 按金额降序排列（花钱最多的分类排最前面）
  result.sort((a, b) => b.total_amount - a.total_amount)
  return result
}

/**
 * 每日支出/收入趋势（柱状图使用）
 *
 * 同样使用 Map 聚合模式，以日期为 key 分组统计每天的总额和条数。
 * 与 getCategoryStats 的区别是分组维度不同（按天 vs 按分类）。
 *
 * @param year - 年份
 * @param month - 月份
 * @param type - 可选，筛选支出或收入
 * @returns 按日期升序排列的每日统计数据
 *
 * @example
 * getDailyTrend(2026, 7, 'expense')
 * // => [
 * //   { date: '2026-07-01', total_amount: 125.5, record_count: 3 },
 * //   { date: '2026-07-02', total_amount: 80, record_count: 1 },
 * //   ...
 * // ]
 */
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

  // Map 聚合：以日期为 key，累加金额和记录数
  const dailyMap = new Map<string, { total_amount: number; record_count: number }>()
  records.forEach(r => {
    const entry = dailyMap.get(r.date) || { total_amount: 0, record_count: 0 }
    entry.total_amount += r.amount
    entry.record_count++
    dailyMap.set(r.date, entry)
  })

  // 转为数组并按日期升序排列
  return Array.from(dailyMap.entries())
    .map(([date, data]) => ({
      date,
      total_amount: Math.round(data.total_amount * 100) / 100,
      record_count: data.record_count
    }))
    .sort((a, b) => a.date.localeCompare(b.date))  // 日期升序，时间轴从左到右
}

/**
 * 获取所有有记账记录的年份和月份列表（用于统计页面的月份选择器）
 *
 * 【实现方式】
 * 遍历所有记录的日期，提取 "YYYY-MM" 组合放入 Set 去重，
 * 然后解析回 {year, month} 对象，按时间降序排列。
 *
 * @returns 去重后的年月列表，按时间降序（最新的排前面）
 *
 * @example
 * getAvailableMonths()
 * // => [{ year: 2026, month: 7 }, { year: 2026, month: 6 }, { year: 2025, month: 12 }]
 */
export function getAvailableMonths(): { year: number; month: number }[] {
  // Set 自动去重：多个记录在同一个月，只保留一个
  const monthSet = new Set<string>()
  appData.records.forEach(r => {
    const [y, m] = r.date.split('-')
    monthSet.add(`${y}-${m}`)  // 如 "2026-07"
  })

  return Array.from(monthSet)
    .map(s => {
      const [year, month] = s.split('-')
      return { year: parseInt(year), month: parseInt(month) }
    })
    // 降序排列：先按年降序，同年再按月降序
    .sort((a, b) => b.year - a.year || b.month - a.month)
}

/**
 * 确保收入分类存在（旧数据迁移用）
 *
 * 【使用场景】
 * 早期版本的瓦特记账只有支出功能，分类表中没有 type 字段。
 * 升级到新版后，分类数据中缺少收入分类。此函数检测并补充。
 *
 * 如果已经存在 type='income' 的分类（说明已迁移或新版安装），直接跳过。
 *
 * 【副作用】向 appData 追加6个收入大类和对应的小类，调用 save()
 */
function ensureIncomeCategoriesExist(): void {
  // 检查是否已有收入分类，有则跳过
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
// 以下函数允许用户在 APP 内自定义分类（增删改）

/**
 * 添加一级分类
 *
 * @param name - 分类名称（如 "宠物开销"）
 * @param icon - 分类图标（emoji，如 "🐱"）
 * @returns 新创建的分类 ID
 *
 * 【副作用】向 appData.categories 追加新分类，sort_order 自动排到末尾
 */
export function addCategory(name: string, icon: string): number {
  const maxSort = appData.categories.reduce((max, c) => Math.max(max, c.sort_order), 0)
  const id = Math.max(...appData.categories.map(c => c.id), 0) + 1
  appData.categories.push({ id, name, icon, sort_order: maxSort + 1 })
  save()
  return id
}

/**
 * 更新一级分类的名称和图标
 *
 * @param id - 分类 ID
 * @param name - 新名称
 * @param icon - 新图标
 * @returns true 成功，false 未找到
 */
export function updateCategory(id: number, name: string, icon: string): boolean {
  const cat = appData.categories.find(c => c.id === id)
  if (!cat) return false
  cat.name = name
  cat.icon = icon
  save()
  return true
}

/**
 * 删除一级分类（软删除：不删记录，只做级联清理）
 *
 * 【级联删除逻辑（按顺序执行3步）】
 *
 * 第1步：从 categories 数组中移除该分类。
 *
 * 第2步：级联删除该分类下的所有二级分类。
 *   先收集受影响的二级分类 ID 列表（用于第3步清理），
 *   然后从 subCategories 数组中过滤掉这些分类。
 *
 * 第3步：清理所有受影响的记录，将它们"解绑"：
 *   - 如果记录的 category_id 等于被删除的分类 ID：
 *     将 category_id 设为 0（0 = "未分类" 的约定值，表示该记录不再属于任何分类）
 *     同时将 sub_category_id 也设为 null（一级都没了，二级更无从谈起）
 *   - 如果记录的 sub_category_id 属于被级联删除的二级分类：
 *     将 sub_category_id 设为 null（二级被删了，但一级可能还保留）
 *
 * 【为什么不直接删除关联记录？】
 * 分类只是标签。用户删除了"交通出行"分类，不该把历史交通费记录也删掉。
 * 将这些记录标记为 category_id=0（未分类），用户仍能看到历史数据，
 * 也可以后续手动把它们归入其他分类。
 *
 * @param id - 要删除的一级分类 ID
 * @returns true 删除成功，false 未找到该分类
 *
 * 【副作用】修改 categories、subCategories 和 records 三个数组
 */
export function deleteCategory(id: number): boolean {
  const idx = appData.categories.findIndex(c => c.id === id)
  if (idx === -1) return false

  // 第1步：删除一级分类
  appData.categories.splice(idx, 1)

  // 第2步：收集并删除该分类下的所有二级分类
  const subIds = appData.subCategories.filter(s => s.category_id === id).map(s => s.id)
  appData.subCategories = appData.subCategories.filter(s => s.category_id !== id)

  // 第3步：清理受影响记录的分类关联
  appData.records.forEach(r => {
    if (r.category_id === id) {
      // category_id = 0 是约定值，表示"未分类"
      // 前端展示时：如果 category_id === 0，显示为"未分类"而非报错
      r.category_id = 0
      r.sub_category_id = null
    }
    if (r.sub_category_id && subIds.includes(r.sub_category_id)) {
      r.sub_category_id = null
    }
  })
  save()
  return true
}

/**
 * 添加二级分类
 *
 * @param categoryId - 所属一级分类的 ID
 * @param name - 二级分类名称（如 "夜宵"）
 * @returns 新创建的二级分类 ID
 *
 * 【技术细节：Math.max(..., 0) 中的 ,0 是做什么的？】
 * 当 subCategories 数组为空时（没有任何二级分类），
 *   Math.max(...[]) 的结果是 -Infinity（JavaScript 的数学约定）。
 * 如果直接 -Infinity + 1 = 仍然是 -Infinity，会导致 ID 异常。
 * 所以加上 ,0 作为兜底：Math.max(-Infinity, 0) = 0，然后 0 + 1 = 1。
 * 同理，reduce((max, s) => Math.max(max, s.sort_order), 0) 中的 ,0 也是兜底：
 * 如果该分类下没有任何二级分类，maxSort = 0，新分类 sort_order = 0 + 1 = 1。
 *
 * 【副作用】向 appData.subCategories 追加新分类
 */
export function addSubCategory(categoryId: number, name: string): number {
  // 找到该一级分类下 sort_order 的最大值（没有二级分类时默认为 0）
  const maxSort = appData.subCategories
    .filter(s => s.category_id === categoryId)
    .reduce((max, s) => Math.max(max, s.sort_order), 0)  // ,0 是空数组时的兜底值

  // 计算新 ID：所有二级分类中最大的 ID + 1（空数组时 ,0 兜底，结果为 1）
  const id = Math.max(...appData.subCategories.map(s => s.id), 0) + 1

  // sort_order 比当前最大值 +1，排在该分类最后
  appData.subCategories.push({ id, category_id: categoryId, name, sort_order: maxSort + 1 })
  save()
  return id
}

/**
 * 更新二级分类名称
 *
 * @param id - 二级分类 ID
 * @param name - 新名称
 * @returns true 成功，false 未找到
 */
export function updateSubCategory(id: number, name: string): boolean {
  const sub = appData.subCategories.find(s => s.id === id)
  if (!sub) return false
  sub.name = name
  save()
  return true
}

/**
 * 删除二级分类（同样不删除关联记录，只将记录的子分类字段清空）
 *
 * @param id - 二级分类 ID
 * @returns true 成功，false 未找到
 *
 * 【副作用】从 subCategories 移除该分类，并将关联记录的 sub_category_id 设为 null
 */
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

/**
 * 获取月度预算金额
 *
 * 【关于 monthlyBudget = 0 的含义】
 * monthlyBudget 的初始值是 0，这里 0 表示"用户还没有设置过预算"，
 * 而不是"用户把预算设为了 0 元"（设 0 元预算没有实际意义）。
 * 前端展示时：如果 getMonthlyBudget() 返回 0，应显示"未设置"而非"预算 0 元"。
 *
 * @returns 当前预算金额（元），0 表示未设置
 */
export function getMonthlyBudget(): number {
  // ?? 0 是额外保护：如果 monthlyBudget 意外为 null/undefined，返回 0
  return appData.monthlyBudget ?? 0
}

/**
 * 设置月度预算金额
 *
 * @param amount - 预算金额（元），传 0 可视为清除/重置预算
 *
 * 【副作用】修改 appData.monthlyBudget，调用 save()
 */
export function setMonthlyBudget(amount: number): void {
  appData.monthlyBudget = amount
  save()
}
