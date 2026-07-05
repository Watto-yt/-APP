/**
 * 统计分析页 —— 用图表直观展示收支数据
 *
 * 【页面组成】
 * 1. 月份选择器 —— 右上角下拉框，切换查看不同月份的统计数据
 * 2. 支出概览卡片 —— 本月总支出、支出笔数、日均支出（3 个统计卡片）
 * 3. 收入概览卡片 —— 本月总收入、收入笔数、本月结余（收入 - 支出）
 * 4. 分类支出占比饼图（环形图）—— 展示各一级分类的支出金额占比
 * 5. 每日支出趋势柱状图 —— 展示当月每天的支出金额变化
 * 6. 分类明细表 —— 表格形式列出各分类的金额、笔数、占比（带进度条）
 *
 * 【数据来源】
 * 所有统计数据由 Electron 主进程的 getStats API 返回，存储在 Zustand store 中。
 * 切换月份时调用 loadStats(year, month) 重新获取。
 */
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
    monthlyStats,        // 支出月度统计（总金额、笔数、有记录天数）
    categoryStats,       // 支出分类统计（各分类金额、笔数、占比）
    dailyTrend,          // 支出每日趋势（每天的总金额）
    incomeMonthlyStats,  // 收入月度统计
    incomeCategoryStats, // 收入分类统计
    incomeDailyTrend,    // 收入每日趋势
    loadingStats,        // 统计数据加载中
    availableMonths,     // 有记账记录的所有月份列表
    loadStats,           // 加载指定月份的统计数据
    loadAvailableMonths  // 加载有记录的所有月份
  } = useAppStore()
  // 当其他组件（如记账页）新增记录后，refreshTrigger +1，触发本页重新加载统计数据
  const refreshTrigger = useAppStore(s => s.refreshTrigger)

  // 页面初始化 & refreshTrigger 变化时重新加载
  useEffect(() => {
    loadAvailableMonths()
    loadStats(currentYear, currentMonth)
  }, [refreshTrigger])

  /**
   * 处理月份切换
   * 用户在下拉框中选择了新的月份后，更新 store 中的年月并重新加载统计数据
   *
   * @param value - 月份字符串，格式为 "YYYY-MM"，如 "2026-07"
   */
  const handleMonthChange = (value: string) => {
    const [yearStr, monthStr] = value.split('-')
    const year = parseInt(yearStr)
    const month = parseInt(monthStr)
    setCurrentMonth(year, month)
    loadStats(year, month)
  }

  /**
   * 月份下拉框的选项列表
   *
   * 优先使用 availableMonths（后端返回的有记录月份），
   * 如果 availableMonths 为空（可能是首次使用、还没有任何记录），
   * 则兜底使用当前的 year/month 构造单个选项，避免下拉框为空。
   */
  const monthOptions = availableMonths.length > 0
    ? availableMonths.map(m => ({
        value: `${m.year}-${String(m.month).padStart(2, '0')}`, // "2026-07"
        label: `${m.year}年${m.month}月`                          // "2026年7月"
      }))
    : [
        // 兜底：用当前年月构造一个选项
        {
          value: `${currentYear}-${String(currentMonth).padStart(2, '0')}`,
          label: `${currentYear}年${currentMonth}月`
        }
      ]

  /**
   * 饼图（环形图）配置 —— 展示各一级分类的支出金额占比
   *
   * 关键配置说明：
   * - radius: 0.8 —— 外半径占容器宽度的 80%，决定饼图整体大小
   * - innerRadius: 0.6 —— 内半径占容器宽度的 60%，大于 0 即变成"环形图"（中空）。
   *   内半径越大，中间的洞越大。0.6 是一个适中的值，中间留出空间显示总金额/占比。
   * - angleField: 'value' —— 用 value 字段（即金额）来决定每个扇区的角度大小
   * - colorField: 'type' —— 用 type 字段（即分类名）来区分颜色
   * - statistic.customHtml：饼图中心显示的文字。
   *   当用户 hover 到某个扇区时（datum 有值），显示该分类的金额占比百分比；
   *   当用户没有 hover（datum 为空）时，显示当月的总支出金额。
   */
  const pieConfig = {
    data: categoryStats.map((s: CategoryStat) => ({
      type: `${s.category_icon} ${s.category_name}`,
      value: s.total_amount
    })),
    angleField: 'value',
    colorField: 'type',
    radius: 0.8,       // 外半径 80%，控制饼图整体大小
    innerRadius: 0.6,   // 内半径 60%，>0 即为环形图，中间留空显示统计信息
    label: {
      // 每个扇区外侧的标签：显示分类名 + 金额（取整）
      text: (d: { type: string; value: number }) =>
        `${d.type}\n¥${(d.value ?? 0).toFixed(0)}`,
      position: 'outside' as const
    },
    legend: {
      position: 'bottom' as const,   // 图例放在底部
      layout: 'horizontal' as const  // 图例水平排列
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
    // statistic 配置环形图中心显示的文字
    statistic: {
      title: false,
      content: {
        style: {
          fontSize: '14px',
          fontWeight: 'normal'
        },
        /**
         * customHtml 回调 —— 决定环形图中心显示什么内容
         *
         * @param datum - 如果用户鼠标悬停在某个扇区上，datum 有值（该扇区的数据）；
         *                如果鼠标没有悬停，datum 为 undefined
         * 逻辑：
         * - 有 datum（hover 某扇区）→ 计算该分类金额占总金额的百分比并显示
         *   例如 "35.2%" + "占比" 标签
         * - 无 datum（默认状态）→ 显示当月总支出金额
         *   例如 "¥12345" + "总支出" 标签
         */
        customHtml: (_container: HTMLElement, _view: unknown, datum: { value: number } | undefined) => {
          // 计算所有分类的支出总金额
          const total = categoryStats.reduce((s: number, i: CategoryStat) => s + (i.total_amount ?? 0), 0)
          if (datum && datum.value) {
            // 用户 hover 到某个扇区：计算并显示该分类占比百分比
            const pct = total > 0 ? ((datum.value / total) * 100).toFixed(1) : '0.0'
            return `<div style="text-align:center"><div style="font-size:20px;font-weight:bold">${pct}%</div><div style="font-size:12px;color:#999">占比</div></div>`
          }
          // 默认状态：显示总支出金额
          return `<div style="text-align:center"><div style="font-size:20px;font-weight:bold">¥${total.toFixed(0)}</div><div style="font-size:12px;color:#999">总支出</div></div>`
        }
      }
    }
  }

  /**
   * 柱状图配置 —— 展示当月每天的支出金额趋势
   *
   * 关键配置说明：
   * - xField: 'date' —— X 轴为日期（格式 M/D，如 "7/5"）
   * - yField: 'amount' —— Y 轴为金额
   * - radiusTopLeft / radiusTopRight: 8 —— 每个柱子顶部左右两边各有 8px 圆角，
   *   让柱状图看起来更柔和，不那么尖锐
   * - color: '#1677ff' —— 柱子颜色为蓝色（Ant Design 主题色）
   */
  const columnConfig = {
    // 将日期格式化为 "M/D" 格式，如 "7/5"，更适合在 X 轴上显示
    data: dailyTrend.map((d: DailyTrend) => ({
      date: dayjs(d.date).format('M/D'),
      amount: d.total_amount
    })),
    xField: 'date',
    yField: 'amount',
    axis: {
      y: {
        title: '金额 (元)' // Y 轴标题
      }
    },
    style: {
      radiusTopLeft: 8,   // 柱子左上角圆角 8px
      radiusTopRight: 8   // 柱子右上角圆角 8px，形成圆角柱状图效果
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

  /**
   * 分类明细表列定义
   *
   * 展示各一级分类的详细信息：
   * - 分类名（带图标）
   * - 金额（可排序）
   * - 笔数
   * - 占比（带进度条可视化，蓝色条长度对应百分比）
   */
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
      // 占比列用进度条 + 百分比数字展示，进度条长度 = 百分比值
      // Math.min(v, 100) 防止超过 100% 时进度条溢出容器
      render: (v: number) => (
        <div className="flex items-center gap-2">
          {/* 进度条背景 */}
          <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden max-w-[100px]">
            {/* 进度条填充部分，宽度 = 百分比值 */}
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

  // 加载中状态：显示居中的 Spin 加载动画
  if (loadingStats) {
    return (
      <div className="flex justify-center items-center py-24">
        <Spin size="large" tip="加载统计数据中..." />
      </div>
    )
  }

  // 判断是否有数据：支出或收入任一有记录就算有数据
  const hasData = (monthlyStats && monthlyStats.record_count > 0) || (incomeMonthlyStats && incomeMonthlyStats.record_count > 0)

  // 无数据状态：仍然显示月份选择器，但主体区域显示 Empty 提示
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
      {/* ========== 月份选择器 ==========
          放在页面右上角，用户可以选择查看不同月份的统计 */}
      <div className="flex justify-end mb-4">
        <Select
          value={`${currentYear}-${String(currentMonth).padStart(2, '0')}`}
          onChange={handleMonthChange}
          options={monthOptions}
          className="w-40"
        />
      </div>

      {/* ========== 支出概览卡片（3 个） ==========
          展示本月支出的核心指标 */}
      <Row gutter={[16, 16]} className="!mb-3">
        <Col xs={24} sm={8}>
          <Card bordered={false}>
            <Statistic
              title="💰 本月支出"
              value={monthlyStats?.total_amount ?? 0}
              precision={2}  // 保留 2 位小数
              prefix={<WalletOutlined />}
              suffix="元"
              valueStyle={{ color: '#cf1322', fontWeight: 'bold' }} // 红色，支出语义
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
              {/* 日均支出 = 总支出 / 有记录的天数。
                  用"有记录的天数"而非"当月总天数"更合理：
                  因为没花钱的日子不算消费日，用当月总天数会拉低日均值。
                  例如：只在 7 月 1 日花了 100 元，日均 = 100/1 = 100 元/天，
                  而不是 100/31 = 3.23 元/天 */}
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

      {/* ========== 收入概览卡片（3 个） ==========
          展示本月收入的核心指标 + 结余 */}
      <Row gutter={[16, 16]} className="!mb-6">
        <Col xs={24} sm={8}>
          <Card bordered={false}>
            <Statistic
              title="💵 本月收入"
              value={incomeMonthlyStats?.total_amount ?? 0}
              precision={2}
              prefix={<WalletOutlined />}
              suffix="元"
              valueStyle={{ color: '#389e0d', fontWeight: 'bold' }} // 绿色，收入语义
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
              {/* 结余 = 收入总额 - 支出总额。
                  正数（收入 >= 支出）显示绿色，表示本月有结余；
                  负数（支出 > 收入）显示红色，表示本月超支 */}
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

      {/* ========== 图表区 ==========
          左侧：分类支出占比饼图（占 14/24 列宽）
          右侧：每日支出趋势柱状图（占 10/24 列宽） */}
      <Row gutter={[16, 16]} className="!mb-6">
        {/* 饼图 —— 分类支出占比 */}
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

        {/* 柱状图 —— 每日支出趋势 */}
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

      {/* ========== 分类明细表 ==========
          以表格形式展示各分类的金额、笔数、占比。
          占比列带有进度条可视化，蓝色条长度直观反映占比大小。
          不分页（pagination={false}），因为一级分类数量有限。 */}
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
