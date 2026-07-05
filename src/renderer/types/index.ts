/**
 * ============================================================
 * 瓦特记账 — 渲染进程类型定义
 * ============================================================
 *
 * 【这个文件是做什么的？】
 * 定义渲染进程（React 前端页面）中使用的所有 TypeScript 类型。
 * 有了这些类型定义，编辑器（VS Code）就能在你写代码时给出智能提示、
 * 自动补全和错误检查。
 *
 * 【为什么这里有一些类型和 database.ts 里的看起来一样？】
 * 因为 Electron 应用有两个独立的 JavaScript 运行环境：
 *
 *   ┌─ 主进程 (Main Process)  ─┐
 *   │  运行 Node.js             │
 *   │  负责：数据库操作、文件IO   │
 *   │  类型定义在 src/main/ 中  │
 *   └──────────────────────────┘
 *              │ IPC 通信
 *              │ (JSON 序列化/反序列化)
 *   ┌─ 渲染进程 (Renderer Process) ─┐
 *   │  运行在 Chromium 浏览器中      │
 *   │  负责：UI 界面展示             │
 *   │  类型定义在本文件              │
 *   └──────────────────────────────┘
 *
 * 主进程和渲染进程是隔离的 JS 上下文，互相不能 `import` 对方的文件。
 * 所以即使两个进程中有同名的类型（如 Category、RecordRow），
 * 也必须各自定义一份。这不是代码重复的问题，而是 Electron 架构决定的。
 *
 * 【和 src/main/database.ts 中类型的对应关系】
 * 本文件的 RecordRow  === database.ts 中的 RecordRow
 * 本文件的 Category    === database.ts 中的 Category
 * ... 以此类推。
 * 渲染进程中的类型通常更"富"一些（如 RecordWithCategory 额外包含分类名），
 * 因为在 UI 上需要展示更多信息。
 */

// ==================== 分类相关类型 ====================

/**
 * Category — 一级分类
 *
 * 【字段说明】
 * - id：自增主键，数据库自动生成
 * - name：分类名称，如"餐饮饮食"、"交通出行"
 * - icon：分类图标，使用 emoji 字符，如 "🍽️"、"🚗"
 * - type：支出还是收入，"expense" = 支出，"income" = 收入
 * - sort_order：排序序号，数字越小越靠前
 */
export interface Category {
  id: number
  name: string
  icon: string
  type: 'expense' | 'income'
  sort_order: number
}

/**
 * SubCategory — 二级子分类
 *
 * 【字段说明】
 * - id：自增主键
 * - category_id：所属的一级分类 ID（外键，关联 Category 表）
 * - name：子分类名称，如"早餐"、"午餐"、"公交地铁"
 * - sort_order：排序序号
 *
 * 【注意】：SubCategory 没有独立的 icon 和 type 字段，
 * 它继承所属一级分类的 icon 和 type。
 */
export interface SubCategory {
  id: number
  category_id: number
  name: string
  sort_order: number
}

/**
 * CategoryWithSubs — 带子分类的一级分类（"富"版本）
 *
 * 【设计目的】
 * Category 只包含一级分类本身的信息。而 CategoryWithSubs 额外携带了
 * 其下属的所有二级子分类，形成一个"分类树"。这样前端拿到一个数组，
 * 就可以直接渲染出完整的二级分类菜单，不需要再发请求去查子分类。
 *
 * 【使用场景】
 * - 添加账单时，选择分类的下拉菜单（一级 → 二级联动）
 * - 分类管理页面，展示完整的分类体系
 */
export interface CategoryWithSubs extends Category {
  sub_categories: SubCategory[]
}

// ==================== 账单记录相关类型 ====================

/**
 * RecordRow — 数据库中的原始账单记录
 *
 * 【字段说明】
 * - id：自增主键，数据库自动生成，每条记录的唯一标识
 * - type：记录类型，"expense" = 支出，"income" = 收入
 * - amount：金额（单位：人民币元），支持小数点后两位
 * - category_id：所属一级分类 ID（外键）
 * - sub_category_id：所属二级子分类 ID（外键），null 表示没有选子分类
 * - date：记账日期，格式为 "YYYY-MM-DD"（如 "2026-07-05"），
 *   默认填当天，允许用户手动修改
 * - note：备注文字，可选，用户自由填写
 * - created_at：记录创建时间，ISO 时间戳，数据库自动生成
 * - updated_at：记录最后修改时间，ISO 时间戳，数据库自动更新
 *
 * 【注意】RecordRow 只存 category_id 和 sub_category_id（数字），
 * 不存分类名和图标。因为分类名可能会被用户修改，
 * 通过外键关联可以保证修改分类名后所有历史记录自动显示新名称。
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
 * RecordWithCategory — 用于界面展示的"富"版本记录
 *
 * 【设计目的】
 * RecordRow 只有 category_id（数字），界面上需要显示分类名称和图标。
 * RecordWithCategory 在 RecordRow 的基础上，通过 JOIN 查询额外附加了：
 * - category_name：一级分类名称（如 "餐饮饮食"）
 * - category_icon：一级分类图标（如 "🍽️"）
 * - sub_category_name：二级子分类名称（如 "早餐"），没有则为 null
 *
 * 这样 UI 组件拿到数据后可以直接显示，不需要再根据 ID 去查找分类名。
 * 这是一种"用空间换时间"的设计：查询时多做一次 JOIN，
 * 但前端渲染时少了一次查找操作。
 */
export interface RecordWithCategory extends RecordRow {
  category_name: string
  category_icon: string
  sub_category_name: string | null
}

/**
 * CreateRecordInput — 创建新账单记录时需要的输入字段
 *
 * 【为什么单独定义这个类型？】
 * 创建记录时，id、created_at、updated_at 这些字段不需要用户填写，
 * 是由数据库自动生成的。如果直接用 RecordRow 类型，
 * 用户就必须传 id 等字段（赋值为 0 或 null），容易出错且不清晰。
 * 单独定义 CreateRecordInput 让类型系统帮你限定：
 * "创建时只需要填这些字段，其他不用管"。
 *
 * 【字段说明】
 * - sub_category_id：可选（?），因为有些一级分类没有二级子分类
 * - note：可选（?），可以不填备注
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
 * RecordFilter — 账单记录筛选条件
 *
 * 【筛选逻辑】所有字段之间是 AND（且）关系。
 *   例如同时设置 year=2026 和 type='expense'，返回的是
 *   "2026年 AND 支出" 的记录，不是 "2026年 OR 支出"。
 *
 * 【字段说明】
 * - type：按收支类型筛选，"expense" = 只看支出，"income" = 只看收入
 * - year/month：按年/月筛选（对应记录日期）
 * - category_id：按一级分类筛选
 * - keyword：模糊搜索，匹配备注和分类名称
 * - dateFrom/dateTo：日期范围，如 dateFrom="2026-01-01" & dateTo="2026-01-31"
 *   表示只看 1 月份的所有记录
 * - amountMin/amountMax：金额范围，如 amountMin=100 & amountMax=500
 *   表示只看金额在 100-500 元之间的记录
 * - page：分页页码，从 1 开始（不是从 0 开始）
 * - pageSize：每页显示条数
 *
 * 【所有字段都是可选的（?）】不传某个字段代表不按该维度筛选。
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
 * PaginatedResult<T> — 分页查询结果的通用格式
 *
 * 【泛型参数 T】可以是任何类型，如 PaginatedResult<RecordWithCategory>
 *   表示"RecordWithCategory 的分页结果"
 *
 * 【字段说明】
 * - data：当前页的数据数组，长度为 pageSize（最后一页可能少于 pageSize）
 * - total：满足筛选条件的总记录数（不是当前页的记录数）
 *   UI 用 total / pageSize 来计算总页数
 * - page：当前页码（从 1 开始）
 * - pageSize：每页条数
 *
 * 【为什么用泛型？】
 * 不同的数据（账单记录、分类列表等）都可能需要分页。
 * 用泛型写一次 PaginatedResult，所有地方都能复用，避免类型重复定义。
 */
export interface PaginatedResult<T> {
  data: T[]
  total: number
  page: number
  pageSize: number
}

// ==================== 统计数据相关类型 ====================

/**
 * MonthlyStats — 月度汇总统计
 *
 * 【用途】首页总览卡片的三个数字就是这 3 个字段
 *
 * 【字段说明】
 * - total_amount：该月总支出/总收入金额（元）
 * - record_count：该月总记录条数（共记了多少笔账）
 * - days_with_records：该月有记录的天数（不是所有天都有记账）
 */
export interface MonthlyStats {
  total_amount: number
  record_count: number
  days_with_records: number
}

/**
 * CategoryStat — 分类金额统计（用于饼图）
 *
 * 【用途】统计页的饼图，展示"钱都花在哪了"
 *
 * 【字段说明】
 * - category_id：分类 ID
 * - category_name：分类名称（如 "餐饮饮食"）
 * - category_icon：分类图标（如 "🍽️"）
 * - total_amount：该分类的合计金额
 * - record_count：该分类的记录条数
 * - percentage：该分类占总金额的百分比（如 35.5 表示 35.5%），
 *   所有分类的 percentage 加起来 = 100
 */
export interface CategoryStat {
  category_id: number
  category_name: string
  category_icon: string
  total_amount: number
  record_count: number
  percentage: number
}

/**
 * DailyTrend — 每日支出/收入趋势（用于柱状图）
 *
 * 【用途】统计页的趋势图，X 轴是日期，Y 轴是金额，
 *   一眼看出哪天花得多、哪天花得少
 *
 * 【字段说明】
 * - date：日期，格式 "YYYY-MM-DD"
 * - total_amount：当天的合计金额
 * - record_count：当天的记录条数
 */
export interface DailyTrend {
  date: string
  total_amount: number
  record_count: number
}

// ==================== Electron 通信桥接类型 ====================

/**
 * ElectronAPI — window.electronAPI 的 TypeScript 类型定义
 *
 * 【背景知识 — Electron 的 IPC 通信】
 * Electron 应用分为主进程和渲染进程，两者通过 IPC（进程间通信）交互。
 * 渲染进程不能直接操作数据库或文件系统，
 * 必须通过 preload 脚本暴露的 API 向主进程"发请求"。
 *
 * 【preload 脚本做了什么？】
 * preload 脚本（src/main/preload.ts）在渲染进程的 window 对象上
 * 挂载了一个 electronAPI 属性，每个方法内部封装了 IPC 调用。
 * 例如 window.electronAPI.getRecords(filter) 内部实际上是：
 *   ipcRenderer.invoke('get-records', filter)
 * -- 通过 Electron 的 IPC 通道把请求发给主进程，等主进程返回结果。
 *
 * 【这个接口的作用】
 * 告诉 TypeScript："window.electronAPI 有哪些方法、每个方法接受什么参数、
 * 返回什么类型的 Promise"。这样在 VS Code 中写代码时：
 * - 输入 `window.electronAPI.` 会自动列出所有可用方法
 * - 参数错误会有红色波浪线提示
 * - 返回值类型自动推断，不需要手动标注
 *
 * 【方法命名约定】
 * 所有方法返回 Promise<T>，因为 IPC 通信是异步的（发请求→等主进程处理→返回）。
 * 调用时需要用 await 或 .then()。
 */
export interface ElectronAPI {
  /** 获取全部分类（含二级子分类） */
  getCategories: () => Promise<CategoryWithSubs[]>
  /** 新增一条账单记录，返回新记录的 ID */
  addRecord: (input: CreateRecordInput) => Promise<number>
  /** 更新一条账单记录，返回是否成功 */
  updateRecord: (id: number, input: CreateRecordInput) => Promise<boolean>
  /** 删除一条账单记录，返回是否成功 */
  deleteRecord: (id: number) => Promise<boolean>
  /** 分页查询账单记录（支持筛选） */
  getRecords: (filter?: RecordFilter) => Promise<PaginatedResult<RecordWithCategory>>
  /** 根据 ID 查询单条记录（编辑时使用） */
  getRecordById: (id: number) => Promise<RecordWithCategory | null>
  /** 月度汇总统计 */
  getMonthlyStats: (year: number, month: number, type?: 'expense' | 'income') => Promise<MonthlyStats>
  /** 分类金额分布统计 */
  getCategoryStats: (year: number, month: number, type?: 'expense' | 'income') => Promise<CategoryStat[]>
  /** 每日金额趋势统计 */
  getDailyTrend: (year: number, month: number, type?: 'expense' | 'income') => Promise<DailyTrend[]>
  /** 获取数据库中有记录的所有月份 */
  getAvailableMonths: () => Promise<{ year: number; month: number }[]>

  // ---- 分类管理 ----
  /** 新增一级分类 */
  addCategory: (name: string, icon: string) => Promise<number>
  /** 修改一级分类 */
  updateCategory: (id: number, name: string, icon: string) => Promise<boolean>
  /** 删除一级分类 */
  deleteCategory: (id: number) => Promise<boolean>
  /** 新增二级子分类 */
  addSubCategory: (catId: number, name: string) => Promise<number>
  /** 修改二级子分类 */
  updateSubCategory: (id: number, name: string) => Promise<boolean>
  /** 删除二级子分类 */
  deleteSubCategory: (id: number) => Promise<boolean>

  // ---- 预算 ----
  /** 获取当前月度预算（元） */
  getBudget: () => Promise<number>
  /** 设置月度预算（元） */
  setBudget: (amount: number) => Promise<void>

  // ---- 导出 ----
  /** 导出账单记录为 CSV 文件 */
  exportRecords: (year?: number, month?: number) => Promise<{ success: boolean; count?: number; path?: string; reason?: string }>
}

/**
 * ============================================================
 * 全局 Window 类型扩充 (Global Type Augmentation)
 * ============================================================
 *
 * 【这段代码在做什么？】
 * 告诉 TypeScript 编译器："全局的 window 对象上有一个 electronAPI 属性，
 * 它的类型是 ElectronAPI。" 写完之后，整个项目任何地方都可以直接写
 * `window.electronAPI.xxx()`，TypeScript 不会报错，而且有完整的代码补全。
 *
 * 【为什么需要这段代码？—— 核心问题】
 * 浏览器原生的 window 对象上并没有 electronAPI 这个属性。
 * electronAPI 是由 preload 脚本（src/main/preload.ts）在应用启动时
 * 通过 contextBridge.exposeInMainWorld() 动态注入到 window 上的。
 *
 *   应用启动 → preload.ts 运行 → window.electronAPI 被创建
 *
 * TypeScript 编译器在编译代码时并不知道运行时会发生这件事。
 * 如果不写 declare global，当你写 `window.electronAPI` 时，
 * TypeScript 会报错："类型 'Window' 上不存在属性 'electronAPI'"。
 *
 * 【declare global 是什么？】
 * 这是 TypeScript 的"全局类型扩充"（Global Augmentation）语法。
 * 作用：在不修改 TypeScript 自带的 lib.dom.d.ts（浏览器类型定义文件）
 * 的前提下，向全局类型 Window 添加自定义属性。
 *
 * 【通俗类比】
 * 你有一本 TypeScript 的"字典"（类型定义），字典里定义了 window 对象
 * 有哪些属性。现在你想在字典里加一个新词条"electronAPI"。
 * declare global 就是往这本字典里追加词条的方式。
 *
 * 【关键语法说明】
 * - `declare`：声明，不产生任何 JavaScript 代码，只在编译时生效
 * - `global`：表示要修改的是全局命名空间（不是某个模块内部）
 * - `interface Window`：向已有的 Window 接口添加新属性
 *   注意这里用的是 interface 的"声明合并"特性（declaration merging）：
 *   不是覆盖原来的 Window，而是在原来的基础上追加属性
 *
 * 【编译结果】
 * 这段代码 100% 只存在于 TypeScript 编译阶段。
 * 编译成 JavaScript 后，这段代码完全消失，不会增加任何运行时代码。
 */
declare global {
  interface Window {
    /** 由 preload 脚本注入的 Electron 通信 API */
    electronAPI: ElectronAPI
  }
}
