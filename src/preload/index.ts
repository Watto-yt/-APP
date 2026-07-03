import { contextBridge, ipcRenderer } from 'electron'

// 通过 contextBridge 向渲染进程暴露安全的 API
// 渲染进程通过 window.electronAPI 调用这些方法

const electronAPI = {
  // 分类
  getCategories: () => ipcRenderer.invoke('get-categories'),

  // 记录 CRUD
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

  // 统计
  getMonthlyStats: (year: number, month: number, type?: 'expense' | 'income') =>
    ipcRenderer.invoke('get-monthly-stats', year, month, type),

  getCategoryStats: (year: number, month: number, type?: 'expense' | 'income') =>
    ipcRenderer.invoke('get-category-stats', year, month, type),

  getDailyTrend: (year: number, month: number, type?: 'expense' | 'income') =>
    ipcRenderer.invoke('get-daily-trend', year, month, type),

  getAvailableMonths: () => ipcRenderer.invoke('get-available-months'),

  // 分类管理
  addCategory: (name: string, icon: string) => ipcRenderer.invoke('add-category', name, icon),
  updateCategory: (id: number, name: string, icon: string) => ipcRenderer.invoke('update-category', id, name, icon),
  deleteCategory: (id: number) => ipcRenderer.invoke('delete-category', id),
  addSubCategory: (catId: number, name: string) => ipcRenderer.invoke('add-sub-category', catId, name),
  updateSubCategory: (id: number, name: string) => ipcRenderer.invoke('update-sub-category', id, name),
  deleteSubCategory: (id: number) => ipcRenderer.invoke('delete-sub-category', id),

  // 预算
  getBudget: () => ipcRenderer.invoke('get-budget'),
  setBudget: (amount: number) => ipcRenderer.invoke('set-budget', amount),

  // 导出
  exportRecords: (year?: number, month?: number) => ipcRenderer.invoke('export-records', year, month)
}

contextBridge.exposeInMainWorld('electronAPI', electronAPI)

// TypeScript 类型声明（渲染进程使用）
export type ElectronAPI = typeof electronAPI
