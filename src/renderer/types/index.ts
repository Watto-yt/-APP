// 分类
export interface Category {
  id: number
  name: string
  icon: string
  type: 'expense' | 'income'
  sort_order: number
}

export interface SubCategory {
  id: number
  category_id: number
  name: string
  sort_order: number
}

export interface CategoryWithSubs extends Category {
  sub_categories: SubCategory[]
}

// 记录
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

// 统计
export interface MonthlyStats {
  total_amount: number
  record_count: number
  days_with_records: number
}

export interface CategoryStat {
  category_id: number
  category_name: string
  category_icon: string
  total_amount: number
  record_count: number
  percentage: number
}

export interface DailyTrend {
  date: string
  total_amount: number
  record_count: number
}

// Electron API 类型声明
export interface ElectronAPI {
  getCategories: () => Promise<CategoryWithSubs[]>
  addRecord: (input: CreateRecordInput) => Promise<number>
  updateRecord: (id: number, input: CreateRecordInput) => Promise<boolean>
  deleteRecord: (id: number) => Promise<boolean>
  getRecords: (filter?: RecordFilter) => Promise<PaginatedResult<RecordWithCategory>>
  getRecordById: (id: number) => Promise<RecordWithCategory | null>
  getMonthlyStats: (year: number, month: number, type?: 'expense' | 'income') => Promise<MonthlyStats>
  getCategoryStats: (year: number, month: number, type?: 'expense' | 'income') => Promise<CategoryStat[]>
  getDailyTrend: (year: number, month: number, type?: 'expense' | 'income') => Promise<DailyTrend[]>
  getAvailableMonths: () => Promise<{ year: number; month: number }[]>
  // 分类管理
  addCategory: (name: string, icon: string) => Promise<number>
  updateCategory: (id: number, name: string, icon: string) => Promise<boolean>
  deleteCategory: (id: number) => Promise<boolean>
  addSubCategory: (catId: number, name: string) => Promise<number>
  updateSubCategory: (id: number, name: string) => Promise<boolean>
  deleteSubCategory: (id: number) => Promise<boolean>
  // 预算
  getBudget: () => Promise<number>
  setBudget: (amount: number) => Promise<void>

  // 导出
  exportRecords: (year?: number, month?: number) => Promise<{ success: boolean; count?: number; path?: string; reason?: string }>
}

// 扩展 Window 接口
declare global {
  interface Window {
    electronAPI: ElectronAPI
  }
}
