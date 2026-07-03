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
  // 分类数据
  categories: CategoryWithSubs[]
  loadingCategories: boolean
  loadCategories: () => Promise<void>

  // 记录列表
  records: PaginatedResult<RecordWithCategory> | null
  loadingRecords: boolean
  loadRecords: (filter?: {
    year?: number
    month?: number
    category_id?: number
    keyword?: string
    page?: number
    pageSize?: number
  }) => Promise<void>

  // 当前筛选条件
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
  setFilter: (filter: Partial<AppState['filter']>) => void

  // 月度统计（支出）
  monthlyStats: MonthlyStats | null
  categoryStats: CategoryStat[]
  dailyTrend: DailyTrend[]
  // 月度统计（收入）
  incomeMonthlyStats: MonthlyStats | null
  incomeCategoryStats: CategoryStat[]
  incomeDailyTrend: DailyTrend[]
  loadingStats: boolean
  loadStats: (year: number, month: number) => Promise<void>

  // 可选月份
  availableMonths: { year: number; month: number }[]
  loadAvailableMonths: () => Promise<void>

  // 当前选中的月份（用于统计和筛选）
  currentYear: number
  currentMonth: number
  setCurrentMonth: (year: number, month: number) => void

  // 刷新信号（每次 +1，组件监听此值来刷新数据）
  refreshTrigger: number
  triggerRefresh: () => void
}

const now = new Date()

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
