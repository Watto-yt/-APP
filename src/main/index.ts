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
const isDev = !app.isPackaged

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
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
      devTools: isDev
    }
  })

  // 在浏览器中打开外部链接
  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // 开发环境加载 dev server，生产环境加载打包文件
  if (isDev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// 注册 IPC 处理函数
function registerIpcHandlers(): void {
  // 分类
  ipcMain.handle('get-categories', () => getCategories())

  // 记录 CRUD
  ipcMain.handle('add-record', (_event, input) => addRecord(input))
  ipcMain.handle('update-record', (_event, id, input) => updateRecord(id, input))
  ipcMain.handle('delete-record', (_event, id) => deleteRecord(id))
  ipcMain.handle('get-records', (_event, filter) => getRecords(filter))
  ipcMain.handle('get-record-by-id', (_event, id) => getRecordById(id))

  // 统计
  ipcMain.handle('get-monthly-stats', (_event, year, month, type) => getMonthlyStats(year, month, type))
  ipcMain.handle('get-category-stats', (_event, year, month, type) => getCategoryStats(year, month, type))
  ipcMain.handle('get-daily-trend', (_event, year, month, type) => getDailyTrend(year, month, type))
  ipcMain.handle('get-available-months', () => getAvailableMonths())

  // 分类管理
  ipcMain.handle('add-category', (_event, name, icon) => addCategory(name, icon))
  ipcMain.handle('update-category', (_event, id, name, icon) => updateCategory(id, name, icon))
  ipcMain.handle('delete-category', (_event, id) => deleteCategory(id))
  ipcMain.handle('add-sub-category', (_event, catId, name) => addSubCategory(catId, name))
  ipcMain.handle('update-sub-category', (_event, id, name) => updateSubCategory(id, name))
  ipcMain.handle('delete-sub-category', (_event, id) => deleteSubCategory(id))

  // 预算
  ipcMain.handle('get-budget', () => getMonthlyBudget())
  ipcMain.handle('set-budget', (_event, amount) => setMonthlyBudget(amount))

  // 数据导出
  ipcMain.handle('export-records', async (_event, year?: number, month?: number) => {
    const result = await dialog.showSaveDialog({
      title: '导出账单数据',
      defaultPath: `瓦特记账_${year ?? '全部'}_${month ? String(month).padStart(2, '0') : ''}.csv`,
      filters: [
        { name: 'CSV 文件', extensions: ['csv'] }
      ]
    })

    if (result.canceled || !result.filePath) return { success: false, reason: 'canceled' }

    try {
      const { data } = getRecords({ year, month, pageSize: 999999 })
      // 生成 CSV（UTF-8 with BOM，Excel 可正确识别中文）
      const BOM = '﻿'
      const header = '类型,日期,一级分类,二级分类,金额(元),备注'
      const rows = data.map(r => {
        const note = (r.note || '').replace(/"/g, '""')
        const sub = r.sub_category_name || ''
        const typeLabel = r.type === 'expense' ? '支出' : '收入'
        return `${typeLabel},${r.date},"${r.category_name}","${sub}",${r.amount.toFixed(2)},"${note}"`
      })
      const csv = BOM + header + '\n' + rows.join('\n')
      fs.writeFileSync(result.filePath, csv, 'utf-8')
      return { success: true, count: data.length, path: result.filePath }
    } catch (err) {
      console.error('Export error:', err)
      return { success: false, reason: 'write_error' }
    }
  })
}

app.whenReady().then(() => {
  // 初始化数据库
  initDatabase()

  // 注册 IPC
  registerIpcHandlers()

  // 创建窗口
  createWindow()

  app.on('activate', () => {
    // macOS: 点击 dock 图标时如果没有窗口则新建一个
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// 所有窗口关闭时退出（macOS 除外）
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
