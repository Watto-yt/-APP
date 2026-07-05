/**
 * BudgetCard - 月度预算卡片组件
 *
 * 显示当月支出进度和预算使用情况，核心功能包括：
 * 1. 展示已支出金额 vs 预算金额的对比
 * 2. 进度条直观反映预算消耗比例
 * 3. 超支（红色）、接近预算（黄色）、正常（蓝色）三色预警
 * 4. 点击编辑图标通过 Popover 弹窗修改预算金额
 * 5. 未设置预算时显示引导文案，引导用户点击设置
 *
 * 数据来源：
 * - 预算金额：从后端 JSON 文件读取（window.electronAPI.getBudget）
 * - 当月支出：从后端按月统计查询（window.electronAPI.getMonthlyStats）
 * - 自动响应 currentYear/currentMonth 变化和 refreshTrigger 刷新信号
 */
import React, { useEffect, useState } from 'react'
import { Card, Progress, InputNumber, Button, message, Statistic, Popover } from 'antd'
import { EditOutlined, WalletOutlined, WarningOutlined } from '@ant-design/icons'
import { useAppStore } from '../store/useAppStore'

const BudgetCard: React.FC = () => {
  const { currentYear, currentMonth } = useAppStore()
  const refreshTrigger = useAppStore(s => s.refreshTrigger)
  const [budget, setBudget] = useState(0)
  const [spent, setSpent] = useState(0)
  const [editing, setEditing] = useState(false)
  const [editValue, setEditValue] = useState(0)

  // 当切换月份或有新账单记录时，重新加载预算和支出数据
  useEffect(() => {
    loadBudget()
    loadSpent()
  }, [currentYear, currentMonth, refreshTrigger])

  /**
   * 从后端加载当前月份的预算金额
   *
   * 数据来源：主进程中存储的 JSON 文件（用户通过本组件设置）
   * 如果用户从未设置过预算，返回值通常为 0
   */
  const loadBudget = async () => {
    try {
      const b = await window.electronAPI.getBudget()
      setBudget(b)
    } catch (err) {
      console.error('Failed to load budget:', err)
    }
  }

  /**
   * 从后端加载当前月份的已支出总额
   *
   * 数据来源：主进程中按月统计的所有支出记录汇总
   * 参数说明：
   * - currentYear / currentMonth：当前选中的年份和月份
   * - 'expense'：只统计支出类型，不包含收入
   * - stats.total_amount 是数据库聚合后的总和，为 null 时兜底为 0
   */
  const loadSpent = async () => {
    try {
      const stats = await window.electronAPI.getMonthlyStats(currentYear, currentMonth, 'expense')
      setSpent(stats?.total_amount ?? 0)
    } catch (err) {
      console.error('Failed to load spent:', err)
    }
  }

  // 保存预算到后端
  const handleSaveBudget = async () => {
    try {
      await window.electronAPI.setBudget(editValue)
      setBudget(editValue)
      setEditing(false)
      message.success('预算已设置')
    } catch (err) {
      message.error('设置失败')
    }
  }

  // ── 预算百分比与状态计算 ────────────────────────────────
  //
  // percent：支出占预算的百分比，用于驱动进度条宽度
  // Math.min(..., 100) 的作用：
  //   超支时（如花了 1500，预算 1000），spent/budget*100 = 150%
  //   但进度条只需要 100% 的宽度（满了），所以用 Math.min 限制最大值
  //   超出的部分通过右侧文字和颜色来提示
  const percent = budget > 0 ? Math.min(Math.round((spent / budget) * 100), 100) : 0

  // isOverBudget：是否已经超支（支出 > 预算）
  // 用于显示红色警告图标和"已超预算 ¥xxx"文字
  const isOverBudget = budget > 0 && spent > budget

  // isNearLimit：是否接近预算上限（支出 >= 预算的 80%，但还没超支）
  // 用于显示黄色预警图标，提醒用户注意控制支出
  // 注意：必须排除已超支的情况（!isOverBudget），避免同时显示红黄两个状态
  const isNearLimit = budget > 0 && spent >= budget * 0.8 && !isOverBudget

  /**
   * 根据预算使用情况返回进度条颜色
   *
   * 三档颜色设计：
   * - 红色 (#ff4d4f)：超支 >= 100%，严重警告
   * - 黄色 (#faad14)：接近预算 >= 80%，温和提醒
   * - 蓝色 (#1677ff)：正常 < 80%，与 APP 主题色一致
   */
  const getProgressColor = () => {
    if (isOverBudget) return '#ff4d4f'
    if (isNearLimit) return '#faad14'
    return '#1677ff'
  }

  // ── 预算编辑 Popover 表单 ───────────────────────────────
  //
  // 点击编辑图标或"点击设置"按钮时，弹出一个浮层小窗（Popover）
  // 内含：当前月份提示文字 + 金额输入框 + 保存/取消按钮
  // 输入框特性：最多 6 位整数 + 2 位小数，货币前缀 ¥
  const budgetContent = (
    <div className="w-64 p-2">
      <div className="text-sm text-gray-500 mb-3">设置 {currentYear}年{currentMonth}月 的预算额度</div>
      <InputNumber
        className="w-full mb-3"
        value={editValue}
        onChange={v => setEditValue(v ?? 0)}
        min={0}
        max={999999}
        precision={2}
        prefix="¥"
        placeholder="输入预算金额"
      />
      <div className="flex gap-2">
        <Button type="primary" size="small" onClick={handleSaveBudget}>
          保存
        </Button>
        <Button size="small" onClick={() => setEditing(false)}>
          取消
        </Button>
      </div>
    </div>
  )

  return (
    <Card bordered={false} className="!mb-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4 flex-1">
          <WalletOutlined className="text-2xl text-blue-500" />
          <div className="flex-1">
            <div className="text-sm text-gray-500 mb-1">
              {currentYear}年{currentMonth}月 预算使用情况
              {budget > 0 && (
                /* ===== 已设置预算时：显示编辑图标 =====
                   点击图标弹出 Popover 编辑表单，可修改预算金额
                   图标平时灰色，hover 时变为蓝色，提示可点击 */
                <Popover
                  content={budgetContent}
                  trigger="click"
                  open={editing}
                  onOpenChange={setEditing}
                >
                  <EditOutlined className="ml-2 text-gray-400 cursor-pointer hover:text-blue-500" />
                </Popover>
              )}
            </div>
            {/* ===== 预算显示区域：两种 UI 分支 ===== */}
            {budget > 0 ? (
              /* ── 分支 1：已设置预算 ──
                 显示：已支出金额 / 预算金额 百分比 进度条
                 百分比颜色：超支红色 / 接近黄色 / 正常绿色
                 超支或接近时显示 WarningOutlined 警告图标 */
              <div>
                <div className="flex items-center gap-3 mb-1">
                  {/* 已支出金额（始终红色，突出"花了多少钱"） */}
                  <span className="text-lg font-bold text-red-500">
                    ¥{spent.toLocaleString('zh-CN', { minimumFractionDigits: 2 })}
                  </span>
                  <span className="text-gray-400">/</span>
                  {/* 预算金额 */}
                  <span className="text-gray-600">
                    ¥{budget.toLocaleString('zh-CN', { minimumFractionDigits: 2 })}
                  </span>
                  {/* 百分比：根据状态切换颜色 */}
                  <span className={`text-sm font-medium ml-2 ${isOverBudget ? 'text-red-500' : isNearLimit ? 'text-yellow-500' : 'text-green-500'}`}>
                    {percent}%
                  </span>
                  {/* 警告图标：超支（红色）/ 接近预算（黄色），正常时隐藏 */}
                  {isOverBudget && <WarningOutlined className="text-red-500" />}
                  {isNearLimit && <WarningOutlined className="text-yellow-500" />}
                </div>
                {/* 进度条：颜色随状态变化，不显示内置百分比数字（已在上面展示） */}
                <Progress
                  percent={percent}
                  strokeColor={getProgressColor()}
                  showInfo={false}
                  size="small"
                />
              </div>
            ) : (
              /* ── 分支 2：未设置预算 ──
                 显示引导文案和"点击设置"按钮（默认为 3000 元）
                 用户首次使用时看到这个状态 */
              <div className="text-gray-400">
                未设置预算，
                <Popover
                  content={budgetContent}
                  trigger="click"
                  open={editing}
                  onOpenChange={setEditing}
                >
                  <Button
                    type="link"
                    size="small"
                    onClick={() => setEditValue(3000)}
                    className="!p-0"
                  >
                    点击设置
                  </Button>
                </Popover>
              </div>
            )}
          </div>
        </div>
        {/* ===== 右侧：剩余预算 / 超支提示 =====
             已设置预算时显示：
             - 正常/接近预算：显示"剩余 ¥xxx"（绿色/灰色）
             - 超支：显示"已超预算 ¥xxx"（红色加粗）
             未设置预算时此区域不显示 */}
        {budget > 0 && (
          <div className="text-right">
            {isOverBudget ? (
              <span className="text-red-500 font-medium">已超预算 ¥{(spent - budget).toLocaleString('zh-CN', { minimumFractionDigits: 2 })}</span>
            ) : (
              <span className="text-gray-500">
                剩余 ¥{(budget - spent).toLocaleString('zh-CN', { minimumFractionDigits: 2 })}
              </span>
            )}
          </div>
        )}
      </div>
    </Card>
  )
}

export default BudgetCard
