/**
 * ============================================================
 * 瓦特记账 — Electron Preload 安全桥接层
 * ============================================================
 *
 * 【文件职责】
 * 本文件是 Electron 安全架构的关键组件，运行在"预加载"阶段——
 * 在渲染进程加载网页之前执行，充当主进程和渲染进程之间的安全网关。
 *
 * 【为什么需要 Preload 脚本？—— Electron 三层架构详解】
 *
 * Electron 应用运行着两个独立的进程：
 *
 *   ┌─────────────────────────────────────────────────────────────────┐
 *   │  渲染进程（Renderer Process）                                    │
 *   │  - 运行 React 前端代码（打包后的 index.html + JS）               │
 *   │  - 可以操作 DOM（显示界面、响应用户点击）                        │
 *   │  - 出于安全原因：不能访问 Node.js API（fs、path、process 等）   │
 *   │  - contextIsolation: true 创建了隔离的 JavaScript 上下文         │
 *   │  - nodeIntegration: false 禁止了 require() 功能                   │
 *   │                                                                  │
 *   │  问题来了：渲染进程如何调用主进程的功能（如读取数据库）？        │
 *   │  答案：不能直接调用，需要一个"桥梁"——这就是 Preload 脚本。      │
 *   └──────────────────────────┬──────────────────────────────────────┘
 *                              │
 *                              │  ? 需要通信，但被安全墙隔离
 *                              │
 *   ┌──────────────────────────▼──────────────────────────────────────┐
 *   │  Preload 脚本（本文件）—— 安全桥接层                              │
 *   │  - 在渲染进程启动之前运行                                        │
 *   │  - 可以同时访问 Node.js API 和浏览器的 DOM API                   │
 *   │  - 通过 contextBridge.exposeInMainWorld() 向渲染进程暴露          │
 *   │    一个安全的、有限的 API 对象（window.electronAPI）              │
 *   │  - 只暴露需要的功能，不暴露整个 Node.js 环境                      │
 *   │    （最小权限原则：需要什么给什么，不用的不给）                   │
 *   └──────────────────────────┬──────────────────────────────────────┘
 *                              │
 *                              │  IPC 通信（ipcRenderer.invoke）
 *                              │
 *   ┌──────────────────────────▼──────────────────────────────────────┐
 *   │  主进程（Main Process）                                          │
 *   │  - 运行 src/main/index.ts 和 src/main/database.ts                │
 *   │  - 可以访问 Node.js API（fs 读写文件、dialog 弹窗等）            │
 *   │  - 通过 ipcMain.handle() 注册处理函数                             │
 *   │  - 处理渲染进程发来的请求并返回结果                                │
 *   └─────────────────────────────────────────────────────────────────┘
 *
 * 【ipcRenderer.invoke vs ipcRenderer.send —— 为什么只用 invoke？】
 *
 * invoke（一问一答模式，类似 HTTP 请求）：
 *   - 渲染进程调用 invoke → 主进程 handle 处理 → 返回结果
 *   - 返回 Promise，可以用 await 获取返回值
 *   - 适合：查询数据、增删改操作、导出文件（需要等待结果的操作）
 *
 * send（单向发送，类似 UDP）：
 *   - 渲染进程发送消息 → 主进程监听 on 接收 → 没有返回值
 *   - 适合：通知类操作（如"关闭窗口"、"最小化"），不需要返回值
 *
 * 本项目所有操作都需要获取返回值（如查询结果、操作是否成功），
 * 所以统一使用 invoke 模式。
 *
 * 【为什么 preload 中重复声明了类型？】
 * TypeScript 的 import/export 机制在 preload 脚本中有特殊限制。
 * Electron 的 contextBridge 要求暴露的对象必须是"可序列化的简单对象"，
 * 不能包含函数引用或跨进程的引用。为了类型安全，
 * 这里把函数参数的类型在 preload 中也声明了一遍。
 * 渲染进程通过 `ElectronAPI` 类型（第73行导出）获得类型提示。
 *
 * @module preload
 */

import { contextBridge, ipcRenderer } from 'electron'

// 通过 contextBridge 向渲染进程暴露安全的 API
// 渲染进程通过 window.electronAPI 调用这些方法

/**
 * 暴露给渲染进程的 API 对象
 *
 * 渲染进程中访问方式：
 * ```ts
 * // 在 React 组件中
 * const categories = await window.electronAPI.getCategories()
 * const records = await window.electronAPI.getRecords({ year: 2026, month: 7 })
 * ```
 *
 * 每个方法本质上是一个"发起 IPC 请求 → 等待主进程处理 → 返回结果"的过程。
 * 渲染进程看不到主进程的实现细节，只能通过这里暴露的方法间接访问。
 */
const electronAPI = {
  // ------ 分类查询 ------
  getCategories: () => ipcRenderer.invoke('get-categories'),

  // ------ 记录增删改查（CRUD）------
  // 每个方法都通过 ipcRenderer.invoke 发送请求到主进程
  // 返回值是 Promise，渲染进程中用 await 获取结果
  addRecord: (input: {
    type: 'expense' | 'income'
    amount: number
    category_id: number
    sub_category_id?: number | null
    date: string
    note?: string
  }) => ipcRenderer.invoke('add-record', input),

  updateRecord: (id: number, input: {
    type: 'expense' | 'income'
    amount: number
    category_id: number
    sub_category_id?: number | null
    date: string
    note?: string
  }) => ipcRenderer.invoke('update-record', id, input),

  deleteRecord: (id: number) => ipcRenderer.invoke('delete-record', id),

  getRecords: (filter?: {
    year?: number
    month?: number
    category_id?: number
    keyword?: string
    page?: number
    pageSize?: number
  }) => ipcRenderer.invoke('get-records', filter),

  getRecordById: (id: number) => ipcRenderer.invoke('get-record-by-id', id),

  // ------ 数据统计 ------
  getMonthlyStats: (year: number, month: number, type?: 'expense' | 'income') =>
    ipcRenderer.invoke('get-monthly-stats', year, month, type),

  getCategoryStats: (year: number, month: number, type?: 'expense' | 'income') =>
    ipcRenderer.invoke('get-category-stats', year, month, type),

  getDailyTrend: (year: number, month: number, type?: 'expense' | 'income') =>
    ipcRenderer.invoke('get-daily-trend', year, month, type),

  getAvailableMonths: () => ipcRenderer.invoke('get-available-months'),

  // ------ 分类管理 ------
  addCategory: (name: string, icon: string) => ipcRenderer.invoke('add-category', name, icon),
  updateCategory: (id: number, name: string, icon: string) => ipcRenderer.invoke('update-category', id, name, icon),
  deleteCategory: (id: number) => ipcRenderer.invoke('delete-category', id),
  addSubCategory: (catId: number, name: string) => ipcRenderer.invoke('add-sub-category', catId, name),
  updateSubCategory: (id: number, name: string) => ipcRenderer.invoke('update-sub-category', id, name),
  deleteSubCategory: (id: number) => ipcRenderer.invoke('delete-sub-category', id),

  // ------ 预算管理 ------
  getBudget: () => ipcRenderer.invoke('get-budget'),
  setBudget: (amount: number) => ipcRenderer.invoke('set-budget', amount),

  // ------ 数据导出 ------
  exportRecords: (year?: number, month?: number) => ipcRenderer.invoke('export-records', year, month)
}

/**
 * contextBridge.exposeInMainWorld —— 将 API 对象注入渲染进程的全局作用域
 *
 * 调用后，渲染进程中的所有代码都可以通过 `window.electronAPI` 访问上面的方法。
 *
 * 【工作原理】
 * contextBridge 在渲染进程的隔离上下文中创建了一个"安全的窗口"——
 * 既不在纯网页的 JS 上下文中（无法被恶意代码篡改），
 * 又能让网页代码正常调用。这是 Electron 安全模型的核心机制。
 *
 * 第一个参数 'electronAPI' 是注入的全局变量名（window 上的属性名），
 * 第二个参数 electronAPI 是注入的对象内容。
 */
contextBridge.exposeInMainWorld('electronAPI', electronAPI)

/**
 * TypeScript 类型声明 —— 供渲染进程使用
 *
 * 渲染进程（React 代码）通过以下方式获得类型提示：
 * ```ts
 * import type { ElectronAPI } from '../preload/index'
 * declare const window: Window & { electronAPI: ElectronAPI }
 * ```
 *
 * 这样在写 `window.electronAPI.getRecords(...)` 时，
 * IDE 会自动提示参数类型和返回值类型。
 */
export type ElectronAPI = typeof electronAPI
