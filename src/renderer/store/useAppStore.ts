/**
 * ============================================================
 * 瓦特记账 — 全局状态管理 (Zustand Store)
 * ============================================================
 *
 * 【这个文件是做什么的？】
 * 这是整个应用的"数据中心"。所有需要在不同页面/组件之间共享的数据，
 * 都统一存放在这个 Store 里，避免每个组件各自维护一份数据导致混乱。
 *
 * 【通俗理解】
 * 想象一个"公告板"：任何组件都可以往上面贴数据（写入），也可以从上面看数据（读取）。
 * 当数据变化时，所有在看这个数据的组件都会自动更新界面。
 *
 * 【技术背景 — Zustand 是什么？】
 * Zustand（德语"状态"）是一个轻量级的状态管理库。
 * - 比 Redux 简单：不需要 dispatch、action、reducer 那一套
 * - 比 React Context 高效：数据变化时只重渲染真正用到该数据的组件
 * - 用法直观：类似一个全局变量，但带自动刷新 UI 的能力
 *
 * 【关键概念 — Zustand 的 set 和 get】
 * - set({ key: value })：更新状态。注意它是"浅合并"——
 *   你只传要改的字段就行，其他字段保留原值不变。
 *   例如 set({ loadingRecords: true }) 只会改 loadingRecords，不会影响 records。
 * - get()：返回当前状态快照，用于在异步函数中读取最新值。
 *
 * 【关键设计模式 — refreshTrigger 计数器】
 * 这是一个"变更信号"设计。refreshTrigger 本身只是一个数字，没有任何业务含义。
 * 它的作用是：当任何增删改操作完成后，调用 triggerRefresh() 让数字 +1。
 * 组件通过 useEffect 监听 refreshTrigger 的变化，一旦发现数字变了，
 * 就重新从 Store 获取最新数据。这样就避免了在每个操作后手动调用刷新函数。
 */

import { create } from 'zustand'
import type {
  CategoryWithSubs,
  RecordWithCategory,
  PaginatedResult,
  MonthlyStats,
  CategoryStat,
  DailyTrend
} from '../types'

interface AppState {
  // ==================== 分类数据 ====================

  /**
   * categories — 全应用缓存的分类列表
   *
   * 【数据来源】从数据库加载的分类数据（一级分类 + 其下属的二级子分类）
   * 【缓存策略】整个应用生命周期内只加载一次，因为分类数据是静态的（用户极少修改）
   * 【使用场景】账单列表页显示分类名/图标、填表时选择分类、统计页的饼图
   */
  categories: CategoryWithSubs[]
  /** 分类数据是否正在加载中（用于显示骨架屏或加载动画） */
  loadingCategories: boolean
  /**
   * 从数据库加载全部分类数据
   *
   * 【关键守卫】if (get().categories.length > 0) return
   *   如果已经加载过了，直接跳过。因为分类数据是静态的（不像账单记录会频繁变化），
   *   一次加载后全应用共用。这样避免了重复的 IPC 调用（Electron 的渲染进程和
   *   主进程之间通信每次都经过序列化/反序列化，有性能开销）。
   */
  loadCategories: () => Promise<void>

  // ==================== 记录列表 ====================

  /**
   * records — 当前筛选条件下的账单记录（分页数据）
   *
   * 【数据格式】PaginatedResult，包含当前页的数据数组(data)、总条数(total)、
   *   当前页码(page)、每页条数(pageSize)
   * 【初始值】null，表示尚未加载过任何数据
   * 【何时更新】调用 loadRecords()、切换筛选条件、翻页时
   */
  records: PaginatedResult<RecordWithCategory> | null
  /** 记录列表是否正在加载中 */
  loadingRecords: boolean
  /**
   * 加载记录列表（带分页和筛选）
   *
   * @param filterOverride - 可选的筛选条件覆盖
   *
   * 【filterOverride 参数的使用场景】
   * - 传 override：翻页时。只传 { page: 2 }，其他筛选条件
   *   （如月份、分类）沿用 store 中保存的 filter，不丢失用户已设置的筛选。
   * - 不传 override：初次加载或切换筛选条件时。
   *   此时使用 get().filter 获取当前 store 中存储的完整筛选条件。
   *
   * 【实现细节】通过 ?? 运算符：filterOverride 有值就用它，
   *   否则回退到 get().filter
   */
  loadRecords: (filterOverride?: {
    year?: number
    month?: number
    category_id?: number
    keyword?: string
    page?: number
    pageSize?: number
  }) => Promise<void>

  // ==================== 筛选条件 ====================

  /**
   * filter — 当前生效的筛选条件
   *
   * 【各字段含义】
   * - year/month：按年/月筛选（对应记录日期）
   * - category_id：按一级分类筛选
   * - keyword：模糊搜索，匹配备注和分类名
   * - dateFrom/dateTo：日期范围筛选（ISO 日期字符串，如 "2026-01-01"）
   * - amountMin/amountMax：金额范围筛选（单位：元）
   * - page：当前页码（从 1 开始）
   * - pageSize：每页显示条数（默认 20 条）
   *
   * 【所有筛选条件是 AND（且）关系】：同时设置多个条件时，
   *   返回的是"同时满足所有条件"的记录。
   */
  filter: {
    year?: number
    month?: number
    category_id?: number
    keyword?: string
    dateFrom?: string
    dateTo?: string
    amountMin?: number
    amountMax?: number
    page: number
    pageSize: number
  }
  /**
   * 更新筛选条件（部分更新）
   *
   * 【合并策略】新旧 filter 会合并：只改你传入的字段，其余字段保留。
   *   例如 setFilter({ page: 3 }) 只改页码，不碰其他筛选条件。
   * 【注意】修改 filter 后不会自动加载数据，需要手动调用 loadRecords()
   */
  setFilter: (filter: Partial<AppState['filter']>) => void

  // ==================== 月度统计 ====================

  /**
   * monthlyStats — 支出月度汇总统计
   *
   * 包含三个核心指标：该月总支出金额、记录条数、有记录的天数
   * 【初始值】null，表示尚未加载统计数据
   */
  monthlyStats: MonthlyStats | null
  /**
   * categoryStats — 支出各分类金额分布
   *
   * 用于饼图展示"钱都花在哪儿了"，每个分类包含金额、条数、占比百分比
   */
  categoryStats: CategoryStat[]
  /**
   * dailyTrend — 支出每日趋势
   *
   * 用于柱状图展示"每天花了多少钱"，X 轴是日期，Y 轴是金额
   */
  dailyTrend: DailyTrend[]

  /**
   * incomeMonthlyStats — 收入月度汇总统计
   * incomeCategoryStats — 收入各分类金额分布
   * incomeDailyTrend — 收入每日趋势
   *
   * 【说明】与上面的支出统计对称，分别记录支出和收入的数据，
   *   这样统计页可以"支出/收入"切换展示。
   */
  incomeMonthlyStats: MonthlyStats | null
  incomeCategoryStats: CategoryStat[]
  incomeDailyTrend: DailyTrend[]
  /** 统计数据是否正在加载中 */
  loadingStats: boolean
  /**
   * 加载指定月份的统计数据
   *
   * @param year  - 年份，如 2026
   * @param month - 月份，如 7（注意：采用人类习惯，1=1月，不是 JS 的 0-11）
   *
   * 【为什么用 Promise.all 并发 6 个 IPC 调用？】
   * loadStats 内部一共请求 6 个统计接口：
   *   1. 支出月度汇总  2. 支出分类占比  3. 支出每日趋势
   *   4. 收入月度汇总  5. 收入分类占比  6. 收入每日趋势
   * 这 6 个查询互相之间不存在依赖关系（都是独立查询同一个月份的数据），
   * 所以用 Promise.all 同时发出 6 个请求，等它们全部完成后再一起 set。
   * 如果串行发出（一个等一个），总耗时 = 6 个请求时间之和；
   * 并行发出后，总耗时 ≈ 最慢的那个请求的时间，大大节省了加载等待时间。
   */
  loadStats: (year: number, month: number) => Promise<void>

  // ==================== 可选月份 ====================

  /**
   * availableMonths — 数据库中有记录的所有月份列表
   *
   * 【用途】供月份选择器使用，只显示"有账单记录的月份"，
   *   避免用户选到一个空白月份
   */
  availableMonths: { year: number; month: number }[]
  /** 从数据库加载所有有记录的月份 */
  loadAvailableMonths: () => Promise<void>

  // ==================== 当前选中月份 ====================

  /**
   * currentYear / currentMonth — 当前在统计页和列表页选中的年月
   *
   * 【初始值】应用启动时的当前年月
   * 【关于 `now.getMonth() + 1`】
   *   JavaScript 的 Date.getMonth() 返回值是 0-11（0 = 一月，11 = 十二月），
   *   这是历史遗留设计（源自 Java 的 Calendar 类）。而人类习惯 1-12。
   *   所以需要 +1 转换，让 currentMonth 按人类习惯存储（1=一月）。
   */
  currentYear: number
  currentMonth: number
  setCurrentMonth: (year: number, month: number) => void

  // ==================== 刷新信号 ====================

  /**
   * refreshTrigger — 数据变更通知信号
   *
   * 【设计模式】这是一个"计数器当作信号"的巧妙设计：
   * - refreshTrigger 本身只是一个自增的数字，0 → 1 → 2 → 3 ...
   * - 它没有任何业务含义，唯一的作用就是"变化"本身
   *
   * 【工作流程】
   * 1. 任何组件（列表页、表单提交等）执行增删改操作后，调用 triggerRefresh()
   * 2. triggerRefresh() 让 refreshTrigger 的值 +1
   * 3. 其他组件（如统计卡片、图表）在 useEffect 的依赖数组中监听了 refreshTrigger
   * 4. useEffect 检测到 refreshTrigger 变化，自动触发数据重新加载
   *
   * 【为什么不用事件总线（EventBus）？】
   * 事件总线需要在组件挂载时订阅、卸载时取消订阅，容易遗漏导致内存泄漏。
   * refreshTrigger 模式利用 React 的 useEffect 机制，订阅/取消订阅完全是
   * 框架自动管理的，更安全、更简单。
   *
   * 【类比理解】
   * 就像微信群里的"@所有人"：发送 @所有人 时消息内容不重要，
   * 关键是群里所有人都收到了通知，知道有事发生，然后各自去查看最新情况。
   */
  refreshTrigger: number
  /** 触发全局刷新：让 refreshTrigger +1，所有监听它的组件会重新获取数据 */
  triggerRefresh: () => void
}

/**
 * 获取当前日期时间 — 在模块加载时计算一次（不是每次调用时重新算）
 *
 * 【为什么定义在 store 外部？】
 * 因为 `now` 是一个常量，整个应用启动后不会变。
 * 放在 store 外部避免每次 store 重新计算时创建新的 Date 对象。
 */
const now = new Date()

/**
 * useAppStore — 瓦特记账全局状态
 *
 * 【Zustand 的 create 函数】
 * create<AppState>((set, get) => ({ ... })) 创建一个状态容器。
 * - set：更新状态的函数（支持部分更新，浅合并）
 * - get：读取当前状态的函数（返回完整状态快照）
 * - 返回的是一个 React Hook（useAppStore），组件可以像用 useState 一样用它
 *
 * 【组件中使用方式】
 * 选择单个字段（推荐，性能最优）：
 *   const records = useAppStore(s => s.records)
 * 选择多个字段：
 *   const { records, loadRecords } = useAppStore()
 */
export const useAppStore = create<AppState>((set, get) => ({
  // 分类
  categories: [],
  loadingCategories: false,
  loadCategories: async () => {
    if (get().categories.length > 0) return
    set({ loadingCategories: true })
    try {
      const categories = await window.electronAPI.getCategories()
      set({ categories, loadingCategories: false })
    } catch (err) {
      console.error('Failed to load categories:', err)
      set({ loadingCategories: false })
    }
  },

  // 记录
  records: null,
  loadingRecords: false,
  loadRecords: async (filterOverride) => {
    set({ loadingRecords: true })
    try {
      const f = filterOverride ?? get().filter
      const records = await window.electronAPI.getRecords(f)
      set({ records, loadingRecords: false })
    } catch (err) {
      console.error('Failed to load records:', err)
      set({ loadingRecords: false })
    }
  },

  // 筛选
  filter: {
    page: 1,
    pageSize: 20
  },
  setFilter: (partial) => {
    const newFilter = { ...get().filter, ...partial }
    set({ filter: newFilter })
  },

  // 统计
  monthlyStats: null,
  categoryStats: [],
  dailyTrend: [],
  loadingStats: false,
  loadStats: async (year, month) => {
    set({ loadingStats: true })
    try {
      const [
        monthlyStats, categoryStats, dailyTrend,
        incomeMonthlyStats, incomeCategoryStats, incomeDailyTrend
      ] = await Promise.all([
        window.electronAPI.getMonthlyStats(year, month, 'expense'),
        window.electronAPI.getCategoryStats(year, month, 'expense'),
        window.electronAPI.getDailyTrend(year, month, 'expense'),
        window.electronAPI.getMonthlyStats(year, month, 'income'),
        window.electronAPI.getCategoryStats(year, month, 'income'),
        window.electronAPI.getDailyTrend(year, month, 'income')
      ])
      set({
        monthlyStats, categoryStats, dailyTrend,
        incomeMonthlyStats, incomeCategoryStats, incomeDailyTrend,
        loadingStats: false
      })
    } catch (err) {
      console.error('Failed to load stats:', err)
      set({ loadingStats: false })
    }
  },

  // 可选月份
  availableMonths: [],
  loadAvailableMonths: async () => {
    try {
      const months = await window.electronAPI.getAvailableMonths()
      set({ availableMonths: months })
    } catch (err) {
      console.error('Failed to load available months:', err)
    }
  },

  // 当前月份
  // JS 的 getMonth() 返回 0-11，+1 转成人类习惯的 1-12
  currentYear: now.getFullYear(),
  currentMonth: now.getMonth() + 1,
  setCurrentMonth: (year, month) => {
    set({ currentYear: year, currentMonth: month })
  },

  // 刷新信号
  refreshTrigger: 0,
  triggerRefresh: () => {
    set(state => ({ refreshTrigger: state.refreshTrigger + 1 }))
  }
}))
