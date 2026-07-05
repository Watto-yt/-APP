/**
 * ============================================================
 * 瓦特记账 — Electron 主进程入口
 * ============================================================
 *
 * 【文件职责】
 * 本文件是 Electron 应用的"大脑"，负责：
 * 1. 创建和管理应用窗口
 * 2. 注册 IPC（进程间通信）处理函数，让渲染进程可以调用主进程功能
 * 3. 处理数据导出（CSV 文件保存对话框 + 文件写入）
 * 4. 管理应用生命周期（启动、激活、退出）
 *
 * 【Electron 架构简介】
 * Electron 应用分为两个进程：
 * - 主进程（Main Process）：本文件运行的环境。可以访问 Node.js API
 *   和操作系统功能（文件系统、对话框等），但不能直接操作 DOM。
 * - 渲染进程（Renderer Process）：React 前端代码运行的环境。
 *   可以操作 DOM（显示界面），但出于安全考虑不能直接访问 Node.js API。
 *   两个进程通过 IPC（ipcMain.handle / ipcRenderer.invoke）通信。
 *
 * 【三层架构】
 * 渲染进程(React) → preload桥接(安全网关) → 主进程(本文件) → database.ts(数据层)
 *      ↑                  ↑                      ↑                ↑
 *   用户可见的UI    contextBridge 暴露      IPC 处理函数       JSON 文件存储
 *                  安全的有限 API
 *
 * @module main
 */

import { app, BrowserWindow, ipcMain, shell, dialog } from 'electron'
import fs from 'fs'
import { join } from 'path'
import {
  initDatabase,
  getCategories,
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
  getMonthlyBudget,
  setMonthlyBudget
} from './database'

// 判断是否为开发环境
// app.isPackaged：打包后为 true，开发模式（npm run dev）为 false
const isDev = !app.isPackaged

/**
 * 创建应用主窗口
 *
 * 【窗口配置说明】
 * - width/height: 默认窗口尺寸 1100x750（足够显示表格和图表）
 * - minWidth/minHeight: 最小窗口尺寸 900x600（防止布局被压缩变形）
 * - show: true 立即显示窗口（不等待 ready-to-show 事件）
 * - title: 窗口标题（会显示在标题栏和任务栏）
 *
 * 【webPreferences 安全配置（Electron 安全最佳实践）】
 *
 * 1. contextIsolation: true（上下文隔离——最重要的安全配置）
 *    将渲染进程的 JavaScript 环境与 Electron/Node.js 环境隔离开。
 *    即使渲染进程中运行的网页代码被恶意注入，也无法访问
 *    Node.js API（如 fs 读写文件、process 访问系统信息）。
 *    相当于在渲染进程和 Node.js 之间建了一堵"防火墙"。
 *
 * 2. nodeIntegration: false（禁止渲染进程直接使用 Node.js）
 *    渲染进程中的代码不能使用 require('fs') 这类 Node.js 模块。
 *    如果不关掉这个，恶意网页代码就可以直接读写用户电脑上的文件。
 *    与 contextIsolation: true 配合使用，形成双重保护。
 *
 * 3. sandbox: false（关闭 Chromium 沙箱——为 preload 脚本让步）
 *    Electron 的 sandbox 会限制 preload 脚本的能力，导致
 *    preload 脚本无法使用 Node.js API（如 fs、path）。
 *    因为我们需要在 preload 中使用 contextBridge（来自 electron 模块），
 *    所以必须关闭 sandbox。虽然 sandbox: false 略微降低了
 *    安全隔离性，但 contextIsolation: true + nodeIntegration: false
 *    的组合已经提供了足够的安全防护。
 *
 * 4. preload: 指定预加载脚本路径（编译后位于 out/preload/index.js）
 *    这个脚本在渲染进程加载网页之前运行，可以通过 contextBridge
 *    向网页暴露有限的、可控的 API（见 src/preload/index.ts）。
 *
 * 5. devTools: 只在开发环境允许打开 Chrome DevTools（F12），
 *    生产环境下禁用以保护应用内部信息。
 */
function createWindow(): void {
  const mainWindow = new BrowserWindow({
    width: 1100,
    height: 750,
    minWidth: 900,
    minHeight: 600,
    show: true,
    title: '瓦特记账',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,           // 必须为 false，否则 preload 脚本无法使用 Node API
      contextIsolation: true,   // 【安全核心】隔离渲染进程，防止网页代码直接访问 Node.js
      nodeIntegration: false,   // 【安全核心】禁止渲染进程使用 require()
      devTools: isDev           // 仅开发环境可打开开发者工具
    }
  })

  // 拦截窗口打开请求，用系统默认浏览器打开外部链接
  // 防止渲染进程中的网页代码通过 window.open 创建新的 BrowserWindow
  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)  // 用系统默认浏览器打开（如 Chrome、Edge）
    return { action: 'deny' }        // 拒绝在 Electron 内部打开新窗口
  })

  // 加载前端页面
  // 开发环境：连接 Vite dev server（支持热更新 HMR）
  // 生产环境：加载打包后的静态文件
  if (isDev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

/**
 * 注册 IPC 通信处理函数
 *
 * 【什么是 IPC？】
 * IPC = Inter-Process Communication（进程间通信）。
 * 渲染进程（React 前端）和主进程（Node.js 后端）是两个独立的进程，
 * 它们之间不能直接调用对方的函数。IPC 就是它们对话的"电话线"。
 *
 * 【ipcMain.handle 的工作模式】
 * 使用 handle/handle 模式（类似 HTTP 请求-响应）：
 * - 渲染进程发出请求（ipcRenderer.invoke）
 * - 主进程处理请求并返回结果（ipcMain.handle）
 * - 渲染进程拿到返回值（Promise resolve）
 *
 * 这种模式是异步的：主进程处理期间，渲染进程不会被阻塞（界面不会卡住）。
 *
 * 【_event 参数说明】
 * 每个 handler 的第一个参数 _event 是 IPC 事件对象（IpcMainInvokeEvent），
 * 包含请求来源信息（如发送者的窗口 ID）。
 * 本项目不需要使用这个事件对象，所以用下划线前缀 _ 表示"此参数未使用"。
 * 这是 JavaScript/TypeScript 社区的通用约定，避免 lint 报"未使用变量"警告。
 */
function registerIpcHandlers(): void {
  // ------ 分类查询 ------
  ipcMain.handle('get-categories', () => getCategories())

  // ------ 记录增删改查（CRUD）------
  // _event: IPC 事件对象（未使用，下划线前缀表示忽略）
  ipcMain.handle('add-record', (_event, input) => addRecord(input))
  ipcMain.handle('update-record', (_event, id, input) => updateRecord(id, input))
  ipcMain.handle('delete-record', (_event, id) => deleteRecord(id))
  ipcMain.handle('get-records', (_event, filter) => getRecords(filter))
  ipcMain.handle('get-record-by-id', (_event, id) => getRecordById(id))

  // ------ 数据统计 ------
  ipcMain.handle('get-monthly-stats', (_event, year, month, type) => getMonthlyStats(year, month, type))
  ipcMain.handle('get-category-stats', (_event, year, month, type) => getCategoryStats(year, month, type))
  ipcMain.handle('get-daily-trend', (_event, year, month, type) => getDailyTrend(year, month, type))
  ipcMain.handle('get-available-months', () => getAvailableMonths())

  // ------ 分类管理 ------
  ipcMain.handle('add-category', (_event, name, icon) => addCategory(name, icon))
  ipcMain.handle('update-category', (_event, id, name, icon) => updateCategory(id, name, icon))
  ipcMain.handle('delete-category', (_event, id) => deleteCategory(id))
  ipcMain.handle('add-sub-category', (_event, catId, name) => addSubCategory(catId, name))
  ipcMain.handle('update-sub-category', (_event, id, name) => updateSubCategory(id, name))
  ipcMain.handle('delete-sub-category', (_event, id) => deleteSubCategory(id))

  // ------ 预算管理 ------
  ipcMain.handle('get-budget', () => getMonthlyBudget())
  ipcMain.handle('set-budget', (_event, amount) => setMonthlyBudget(amount))

  // ------ 数据导出（CSV 文件）------
  /**
   * CSV 导出流程：
   * 1. 弹出系统"保存文件"对话框，让用户选择保存位置
   * 2. 查询所有符合条件的记录（pageSize: 999999 = 不分页，导出全部）
   * 3. 生成 CSV 格式文本并写入文件
   *
   * 【CSV 格式关键细节】
   *
   * -- BOM (Byte Order Mark)：`﻿` --
   * 这是文件开头的不可见字符（U+FEFF），作用是告诉 Excel：
   * "这个文件是 UTF-8 编码的！"
   *
   * 如果不加 BOM，Excel 会用系统的默认编码（Windows 上是 GBK/ANSI）
   * 来打开文件，导致中文变成乱码。加了 BOM 后：
   * - Excel 双击打开 → 中文正常显示
   * - WPS 打开 → 中文正常显示
   * - Google Sheets → 自动识别、中文正常显示
   *
   * 代价：macOS 的 Numbers 可能会显示 BOM 为一个奇怪的字符，
   * 但这比"Windows 用户打开全是乱码"好得多（Windows 用户占大多数）。
   *
   * -- padStart(2, '0')：月份补零 --
   * String(month).padStart(2, '0') 的作用是确保月份始终是 2 位数。
   * 例如：month=7 → "07"，month=12 → "12"。
   * 这样文件名始终是 "瓦特记账_2026_07.csv" 而不是 "瓦特记账_2026_7.csv"，
   * 按文件名排序时不会出现 "12" 排在 "7" 前面的问题。
   *
   * -- replace(/"/g, '""')：CSV 双引号转义 --
   * CSV 格式规定：如果字段值中本身包含双引号 "，
   * 必须写成两个连续的双引号 "" 来表示一个双引号。
   * 例如备注 "买了"苹果"手机" → 在 CSV 中写为 "买了""苹果""手机"。
   * 这样 CSV 解析器才能正确区分"数据中的引号"和"字段的定界符"。
   *
   * -- toFixed(2)：金额保留2位小数 --
   * 确保金额始终显示为两位小数（如 35 → "35.00"，35.5 → "35.50"），
   * Excel 打开时不会出现格式不一致的问题。
   */
  ipcMain.handle('export-records', async (_event, year?: number, month?: number) => {
    // 第1步：弹出保存文件对话框
    const result = await dialog.showSaveDialog({
      title: '导出账单数据',
      // 默认文件名：瓦特记账_2026_07.csv（包含年月信息，方便用户归档）
      defaultPath: `瓦特记账_${year ?? '全部'}_${month ? String(month).padStart(2, '0') : ''}.csv`,
      filters: [
        { name: 'CSV 文件', extensions: ['csv'] }
      ]
    })

    // 用户点击了"取消"，不导出
    if (result.canceled || !result.filePath) return { success: false, reason: 'canceled' }

    try {
      // 第2步：查询数据（999999 约等于"全部"，避免分页遗漏数据）
      const { data } = getRecords({ year, month, pageSize: 999999 })

      // 第3步：生成 CSV 内容
      // BOM: 文件开头的不可见字符，告诉 Excel 这个文件是 UTF-8 编码
      const BOM = '﻿'  // 等价于 '﻿'
      // CSV 表头
      const header = '类型,日期,一级分类,二级分类,金额(元),备注'
      // 逐行生成数据行
      const rows = data.map(r => {
        // CSV 转义：将备注中的双引号 " 替换为 ""（CSV 标准转义规则）
        const note = (r.note || '').replace(/"/g, '""')
        const sub = r.sub_category_name || ''
        const typeLabel = r.type === 'expense' ? '支出' : '收入'
        // 用双引号包裹含中文的字段（防止某些工具解析时出错）
        return `${typeLabel},${r.date},"${r.category_name}","${sub}",${r.amount.toFixed(2)},"${note}"`
      })
      // 拼接为完整的 CSV 文本
      const csv = BOM + header + '\n' + rows.join('\n')
      // 写入用户选择的文件路径（UTF-8 编码）
      fs.writeFileSync(result.filePath, csv, 'utf-8')
      return { success: true, count: data.length, path: result.filePath }
    } catch (err) {
      console.error('Export error:', err)
      return { success: false, reason: 'write_error' }
    }
  })
}

/**
 * ============================================================
 * 应用启动流程
 * ============================================================
 *
 * 【启动顺序（必须严格按此顺序执行）】
 * 1. initDatabase()
 *    初始化数据层 → 确定文件路径 → 加载 JSON → 检查数据完整性 → 写入种子数据
 *    这一步必须在其他所有操作之前完成，因为后续的 IPC handler 和
 *    渲染进程都会立即查询数据。
 *
 * 2. registerIpcHandlers()
 *    注册所有 IPC 通道 → 主进程准备好接收渲染进程的请求
 *    这一步必须在 createWindow 之前注册，否则窗口加载后
 *    渲染进程可能发出 IPC 请求但没有 handler 处理（导致报错）。
 *
 * 3. createWindow()
 *    打开应用窗口 → 加载 React 页面 → 显示界面
 *    最后一步执行，此时数据已就绪、IPC 已注册，用户看到的就是完整的应用。
 *
 * 为什么不能并行执行？
 * 虽然 JavaScript 是单线程的，这三个操作看起来不会并发，
 * 但 initDatabase 涉及同步的文件 I/O，如果失败可能会导致后续操作异常。
 * 按顺序执行确保每一步的前置条件都满足后再进行下一步。
 */
app.whenReady().then(() => {
  // 第1步：初始化数据库（加载数据、检查完整性、写入种子数据）
  initDatabase()

  // 第2步：注册 IPC 通信处理函数（让渲染进程可以调用主进程的功能）
  registerIpcHandlers()

  // 第3步：创建并显示应用窗口
  createWindow()

  // macOS 特性：点击 Dock 图标时，如果所有窗口都关了，重新创建一个
  // Windows/Linux 上没有这个行为（窗口全关 = 退出应用）
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

/**
 * 所有窗口关闭时的处理
 *
 * 【macOS vs Windows/Linux 的区别】
 * - macOS 惯例：关闭所有窗口后，应用仍保持运行（菜单栏可见），
 *   用户可以再次从 Dock 打开窗口。所以这里不调用 app.quit()。
 * - Windows/Linux 惯例：关闭所有窗口 = 退出应用。
 *   process.platform === 'darwin' 表示 macOS，其他平台直接退出。
 */
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
