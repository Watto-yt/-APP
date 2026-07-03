import React, { useEffect, useState } from 'react'
import { Row, Col, Card, Statistic } from 'antd'
import {
  CalendarOutlined,
  ClockCircleOutlined,
  ShoppingCartOutlined
} from '@ant-design/icons'
import { useAppStore } from '../store/useAppStore'

interface SummaryData {
  today: number
  thisWeek: number
  thisMonth: number
}

const SummaryCards: React.FC = () => {
  const [summary, setSummary] = useState<SummaryData>({ today: 0, thisWeek: 0, thisMonth: 0 })
  const [loading, setLoading] = useState(true)
  const refreshTrigger = useAppStore(s => s.refreshTrigger)

  useEffect(() => {
    loadSummary()
  }, [refreshTrigger])

  const loadSummary = async () => {
    setLoading(true)
    try {
      const now = new Date()
      const today = now.toISOString().slice(0, 10)

      // 本周一
      const dayOfWeek = now.getDay()
      const monday = new Date(now)
      monday.setDate(now.getDate() - (dayOfWeek === 0 ? 6 : dayOfWeek - 1))
      const weekStart = monday.toISOString().slice(0, 10)

      // 本月
      const year = now.getFullYear()
      const month = now.getMonth() + 1

      const allRecords = await window.electronAPI.getRecords({ type: 'expense', pageSize: 99999 })
      const records = allRecords.data

      const todayTotal = records
        .filter(r => r.date === today)
        .reduce((s, r) => s + r.amount, 0)

      const weekTotal = records
        .filter(r => r.date >= weekStart && r.date <= today)
        .reduce((s, r) => s + r.amount, 0)

      const monthTotal = records
        .filter(r => {
          const [ry, rm] = r.date.split('-')
          return parseInt(ry) === year && parseInt(rm) === month
        })
        .reduce((s, r) => s + r.amount, 0)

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
