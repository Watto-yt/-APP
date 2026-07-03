import React, { useEffect } from 'react'
import {
  Card,
  Statistic,
  Select,
  Empty,
  Spin,
  Row,
  Col,
  Table
} from 'antd'
import {
  WalletOutlined,
  CalendarOutlined,
  FileTextOutlined
} from '@ant-design/icons'
import { Pie, Column } from '@ant-design/charts'
import dayjs from 'dayjs'
import { useAppStore } from '../store/useAppStore'
import type { CategoryStat, DailyTrend } from '../types'

const Statistics: React.FC = () => {
  const {
    currentYear,
    currentMonth,
    setCurrentMonth,
    monthlyStats,
    categoryStats,
    dailyTrend,
    incomeMonthlyStats,
    incomeCategoryStats,
    incomeDailyTrend,
    loadingStats,
    availableMonths,
    loadStats,
    loadAvailableMonths
  } = useAppStore()
  const refreshTrigger = useAppStore(s => s.refreshTrigger)

  useEffect(() => {
    loadAvailableMonths()
    loadStats(currentYear, currentMonth)
  }, [refreshTrigger])

  const handleMonthChange = (value: string) => {
    const [yearStr, monthStr] = value.split('-')
    const year = parseInt(yearStr)
    const month = parseInt(monthStr)
    setCurrentMonth(year, month)
    loadStats(year, month)
  }

  const monthOptions = availableMonths.length > 0
    ? availableMonths.map(m => ({
        value: `${m.year}-${String(m.month).padStart(2, '0')}`,
        label: `${m.year}年${m.month}月`
      }))
    : [
        {
          value: `${currentYear}-${String(currentMonth).padStart(2, '0')}`,
          label: `${currentYear}年${currentMonth}月`
        }
      ]

  // 饼图配置
  const pieConfig = {
    data: categoryStats.map((s: CategoryStat) => ({
      type: `${s.category_icon} ${s.category_name}`,
      value: s.total_amount
    })),
    angleField: 'value',
    colorField: 'type',
    radius: 0.8,
    innerRadius: 0.6,
    label: {
      text: (d: { type: string; value: number }) =>
        `${d.type}\n¥${(d.value ?? 0).toFixed(0)}`,
      position: 'outside' as const
    },
    legend: {
      position: 'bottom' as const,
      layout: 'horizontal' as const
    },
    tooltip: {
      title: 'type',
      items: [
        {
          channel: 'value',
          valueFormatter: (v: number) => `¥${(v ?? 0).toFixed(2)}`
        }
      ]
    },
    statistic: {
      title: false,
      content: {
        style: {
          fontSize: '14px',
          fontWeight: 'normal'
        },
        customHtml: (_container: HTMLElement, _view: unknown, datum: { value: number } | undefined) => {
          const total = categoryStats.reduce((s: number, i: CategoryStat) => s + (i.total_amount ?? 0), 0)
          if (datum && datum.value) {
            const pct = total > 0 ? ((datum.value / total) * 100).toFixed(1) : '0.0'
            return `<div style="text-align:center"><div style="font-size:20px;font-weight:bold">${pct}%</div><div style="font-size:12px;color:#999">占比</div></div>`
          }
          return `<div style="text-align:center"><div style="font-size:20px;font-weight:bold">¥${total.toFixed(0)}</div><div style="font-size:12px;color:#999">总支出</div></div>`
        }
      }
    }
  }

  // 柱状图配置
  const columnConfig = {
    data: dailyTrend.map((d: DailyTrend) => ({
      date: dayjs(d.date).format('M/D'),
      amount: d.total_amount
    })),
    xField: 'date',
    yField: 'amount',
    axis: {
      y: {
        title: '金额 (元)'
      }
    },
    style: {
      radiusTopLeft: 8,
      radiusTopRight: 8
    },
    color: '#1677ff',
    tooltip: {
      items: [
        {
          channel: 'y',
          valueFormatter: (v: number) => `¥${(v ?? 0).toFixed(2)}`
        }
      ]
    }
  }

  // 分类明细表列
  const categoryColumns = [
    {
      title: '分类',
      dataIndex: 'category_name',
      key: 'category_name',
      render: (_: string, record: CategoryStat) => (
        <span>{record.category_icon} {record.category_name}</span>
      )
    },
    {
      title: '金额',
      dataIndex: 'total_amount',
      key: 'total_amount',
      sorter: (a: CategoryStat, b: CategoryStat) => a.total_amount - b.total_amount,
      render: (v: number) => (
        <span className="font-semibold">¥{v.toLocaleString('zh-CN', { minimumFractionDigits: 2 })}</span>
      )
    },
    {
      title: '笔数',
      dataIndex: 'record_count',
      key: 'record_count',
      render: (v: number) => `${v} 笔`
    },
    {
      title: '占比',
      dataIndex: 'percentage',
      key: 'percentage',
      sorter: (a: CategoryStat, b: CategoryStat) => a.percentage - b.percentage,
      render: (v: number) => (
        <div className="flex items-center gap-2">
          <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden max-w-[100px]">
            <div
              className="h-full bg-blue-500 rounded-full transition-all"
              style={{ width: `${Math.min(v, 100)}%` }}
            />
          </div>
          <span className="text-gray-500 text-xs w-12">{v}%</span>
        </div>
      )
    }
  ]

  if (loadingStats) {
    return (
      <div className="flex justify-center items-center py-24">
        <Spin size="large" tip="加载统计数据中..." />
      </div>
    )
  }

  const hasData = (monthlyStats && monthlyStats.record_count > 0) || (incomeMonthlyStats && incomeMonthlyStats.record_count > 0)

  if (!hasData) {
    return (
      <div>
        <div className="flex justify-end mb-4">
          <Select
            value={`${currentYear}-${String(currentMonth).padStart(2, '0')}`}
            onChange={handleMonthChange}
            options={monthOptions}
            className="w-40"
          />
        </div>
        <Empty
          description={`${currentYear}年${currentMonth}月暂无记录`}
          className="py-12"
        />
      </div>
    )
  }

  return (
    <div>
      {/* 月份选择器 */}
      <div className="flex justify-end mb-4">
        <Select
          value={`${currentYear}-${String(currentMonth).padStart(2, '0')}`}
          onChange={handleMonthChange}
          options={monthOptions}
          className="w-40"
        />
      </div>

      {/* 支出概览卡片 */}
      <Row gutter={[16, 16]} className="!mb-3">
        <Col xs={24} sm={8}>
          <Card bordered={false}>
            <Statistic
              title="💰 本月支出"
              value={monthlyStats?.total_amount ?? 0}
              precision={2}
              prefix={<WalletOutlined />}
              suffix="元"
              valueStyle={{ color: '#cf1322', fontWeight: 'bold' }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={8}>
          <Card bordered={false}>
            <Statistic
              title="支出笔数"
              value={monthlyStats?.record_count ?? 0}
              prefix={<FileTextOutlined />}
              suffix="笔"
              valueStyle={{ fontWeight: 'bold' }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={8}>
          <Card bordered={false}>
            <Statistic
              title="日均支出"
              value={
                (monthlyStats && monthlyStats.days_with_records > 0)
                  ? monthlyStats.total_amount / monthlyStats.days_with_records
                  : 0
              }
              precision={2}
              prefix={<CalendarOutlined />}
              suffix="元/天"
              valueStyle={{ fontWeight: 'bold' }}
            />
          </Card>
        </Col>
      </Row>

      {/* 收入概览卡片 */}
      <Row gutter={[16, 16]} className="!mb-6">
        <Col xs={24} sm={8}>
          <Card bordered={false}>
            <Statistic
              title="💵 本月收入"
              value={incomeMonthlyStats?.total_amount ?? 0}
              precision={2}
              prefix={<WalletOutlined />}
              suffix="元"
              valueStyle={{ color: '#389e0d', fontWeight: 'bold' }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={8}>
          <Card bordered={false}>
            <Statistic
              title="收入笔数"
              value={incomeMonthlyStats?.record_count ?? 0}
              prefix={<FileTextOutlined />}
              suffix="笔"
              valueStyle={{ fontWeight: 'bold' }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={8}>
          <Card bordered={false}>
            <Statistic
              title="本月结余"
              value={(incomeMonthlyStats?.total_amount ?? 0) - (monthlyStats?.total_amount ?? 0)}
              precision={2}
              prefix={<span>¥</span>}
              suffix="元"
              valueStyle={{
                color: (incomeMonthlyStats?.total_amount ?? 0) >= (monthlyStats?.total_amount ?? 0) ? '#389e0d' : '#cf1322',
                fontWeight: 'bold'
              }}
            />
          </Card>
        </Col>
      </Row>

      {/* 图表区 */}
      <Row gutter={[16, 16]} className="!mb-6">
        {/* 饼图 —— 分类占比 */}
        <Col xs={24} lg={14}>
          <Card bordered={false} title="📊 分类支出占比">
            {categoryStats.length > 0 ? (
              <div style={{ height: 380 }}>
                <Pie {...pieConfig} />
              </div>
            ) : (
              <Empty description="暂无数据" />
            )}
          </Card>
        </Col>

        {/* 柱状图 —— 每日趋势 */}
        <Col xs={24} lg={10}>
          <Card bordered={false} title="📈 每日支出趋势">
            {dailyTrend.length > 0 ? (
              <div style={{ height: 380 }}>
                <Column {...columnConfig} />
              </div>
            ) : (
              <Empty description="暂无数据" />
            )}
          </Card>
        </Col>
      </Row>

      {/* 分类明细表 */}
      <Card bordered={false} title="📋 分类明细">
        <Table
          dataSource={categoryStats}
          columns={categoryColumns}
          rowKey="category_id"
          pagination={false}
          size="middle"
        />
      </Card>
    </div>
  )
}

export default Statistics
