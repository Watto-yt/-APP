/**
 * SummaryCards - 汇总统计卡片组件
 *
 * 在首页顶部展示三个统计卡片：今日支出、本周支出、本月支出
 * 三个卡片并排显示，使用 Ant Design 的 Row/Col 栅格布局
 * 每个卡片带有不同的图标和颜色，视觉上有区分度
 *
 * 数据来源：
 * - 从后端拉取所有支出记录（一次性获取，不分页）
 * - 在前端按日期范围筛选并求和
 * - 自动响应 refreshTrigger 变化（记完一笔账后触发刷新）
 *
 * 性能说明：
 * - pageSize: 99999 不是真的要取 10 万条，而是"取所有数据"的偷懒写法
 *   因为组件不知道总共有多少条记录，设一个极大值确保一次拿全
 * - 如果将来数据量很大（数万条），可以改为后端聚合统计避免前端遍历
 */
import React, { useEffect, useState } from 'react'
import { Row, Col, Card, Statistic } from 'antd'
import {
  CalendarOutlined,
  ClockCircleOutlined,
  ShoppingCartOutlined
} from '@ant-design/icons'
import { useAppStore } from '../store/useAppStore'

/** 汇总数据的结构：三个时间维度的支出总额 */
interface SummaryData {
  today: number
  thisWeek: number
  thisMonth: number
}

const SummaryCards: React.FC = () => {
  const [summary, setSummary] = useState<SummaryData>({ today: 0, thisWeek: 0, thisMonth: 0 })
  const [loading, setLoading] = useState(true)
  const refreshTrigger = useAppStore(s => s.refreshTrigger)

  // 当有新的账单记录时，自动刷新统计
  useEffect(() => {
    loadSummary()
  }, [refreshTrigger])

  const loadSummary = async () => {
    setLoading(true)
    try {
      const now = new Date()

      // ── 今天的日期字符串（格式：YYYY-MM-DD） ──
      const today = now.toISOString().slice(0, 10)

      // ── 计算本周一的日期 ──
      // JS 的 Date.getDay() 返回值：星期天=0, 星期一=1, ..., 星期六=6
      // 我们需要回溯到今天所在周的周一：
      //   - 如果今天是星期天（0），回退 6 天到周一
      //   - 如果今天是星期一（1），回退 0 天
      //   - 如果今天是星期二（2），回退 1 天
      //   - ...
      //   公式：回退天数 = (dayOfWeek === 0 ? 6 : dayOfWeek - 1)
      const dayOfWeek = now.getDay()
      const monday = new Date(now)
      monday.setDate(now.getDate() - (dayOfWeek === 0 ? 6 : dayOfWeek - 1))
      const weekStart = monday.toISOString().slice(0, 10)

      // ── 当前年份和月份 ──
      // getMonth() 返回 0-11，所以要 +1 得到实际月份
      const year = now.getFullYear()
      const month = now.getMonth() + 1

      // ── 获取所有支出记录 ──
      // pageSize: 99999 的含义：
      //   组件不知道总共有多少条记录，但又需要全部数据来做前端统计
      //   设置一个远大于实际记录数的值（99999），确保一次请求就能拿到全部
      //   这是一种简单粗暴的做法，适用于数据量不大的场景（个人记账通常不会超过几万条）
      const allRecords = await window.electronAPI.getRecords({ type: 'expense', pageSize: 99999 })
      const records = allRecords.data

      // ── 按日期筛选并求和 ──
      // 今日：date 字段精确匹配 today（如 "2026-07-05"）
      const todayTotal = records
        .filter(r => r.date === today)
        .reduce((s, r) => s + r.amount, 0)

      // 本周：date 字段在 [weekStart, today] 范围内
      const weekTotal = records
        .filter(r => r.date >= weekStart && r.date <= today)
        .reduce((s, r) => s + r.amount, 0)

      // 本月：日期字符串的年份和月份分别匹配
      const monthTotal = records
        .filter(r => {
          const [ry, rm] = r.date.split('-')
          return parseInt(ry) === year && parseInt(rm) === month
        })
        .reduce((s, r) => s + r.amount, 0)

      // ── 设置汇总数据 ──
      // Math.round(total * 100) / 100 的作用：修复浮点数精度问题
      // 在 JS 中，0.1 + 0.2 不等于 0.3，而是 0.30000000000000004
      // 通过"乘以100 → 四舍五入取整 → 除以100"来确保显示两位小数
      // 示例：0.1 + 0.2 = 0.30000000000000004 → Math.round(...*100) = 30 → /100 = 0.3 ✓
      setSummary({
        today: Math.round(todayTotal * 100) / 100,
        thisWeek: Math.round(weekTotal * 100) / 100,
        thisMonth: Math.round(monthTotal * 100) / 100
      })
    } catch (err) {
      console.error('Failed to load summary:', err)
    } finally {
      setLoading(false)
    }
  }

  return (
    <Row gutter={[12, 12]} className="!mb-4">
      <Col xs={8}>
        <Card bordered={false} className="text-center hover:shadow-md transition-shadow">
          <Statistic
            title="今日支出"
            value={summary.today}
            precision={2}
            prefix={<ClockCircleOutlined />}
            suffix="元"
            loading={loading}
            valueStyle={{ color: '#1677ff', fontSize: 20 }}
          />
        </Card>
      </Col>
      <Col xs={8}>
        <Card bordered={false} className="text-center hover:shadow-md transition-shadow">
          <Statistic
            title="本周支出"
            value={summary.thisWeek}
            precision={2}
            prefix={<ShoppingCartOutlined />}
            suffix="元"
            loading={loading}
            valueStyle={{ color: '#722ed1', fontSize: 20 }}
          />
        </Card>
      </Col>
      <Col xs={8}>
        <Card bordered={false} className="text-center hover:shadow-md transition-shadow">
          <Statistic
            title="本月支出"
            value={summary.thisMonth}
            precision={2}
            prefix={<CalendarOutlined />}
            suffix="元"
            loading={loading}
            valueStyle={{ color: '#cf1322', fontSize: 20 }}
          />
        </Card>
      </Col>
    </Row>
  )
}

export default SummaryCards
