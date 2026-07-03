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

  useEffect(() => {
    loadBudget()
    loadSpent()
  }, [currentYear, currentMonth, refreshTrigger])

  const loadBudget = async () => {
    try {
      const b = await window.electronAPI.getBudget()
      setBudget(b)
    } catch (err) {
      console.error('Failed to load budget:', err)
    }
  }

  const loadSpent = async () => {
    try {
      const stats = await window.electronAPI.getMonthlyStats(currentYear, currentMonth, 'expense')
      setSpent(stats?.total_amount ?? 0)
    } catch (err) {
      console.error('Failed to load spent:', err)
    }
  }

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

  const percent = budget > 0 ? Math.min(Math.round((spent / budget) * 100), 100) : 0
  const isOverBudget = budget > 0 && spent > budget
  const isNearLimit = budget > 0 && spent >= budget * 0.8 && !isOverBudget

  const getProgressColor = () => {
    if (isOverBudget) return '#ff4d4f'
    if (isNearLimit) return '#faad14'
    return '#1677ff'
  }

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
            {budget > 0 ? (
              <div>
                <div className="flex items-center gap-3 mb-1">
                  <span className="text-lg font-bold text-red-500">
                    ¥{spent.toLocaleString('zh-CN', { minimumFractionDigits: 2 })}
                  </span>
                  <span className="text-gray-400">/</span>
                  <span className="text-gray-600">
                    ¥{budget.toLocaleString('zh-CN', { minimumFractionDigits: 2 })}
                  </span>
                  <span className={`text-sm font-medium ml-2 ${isOverBudget ? 'text-red-500' : isNearLimit ? 'text-yellow-500' : 'text-green-500'}`}>
                    {percent}%
                  </span>
                  {isOverBudget && <WarningOutlined className="text-red-500" />}
                  {isNearLimit && <WarningOutlined className="text-yellow-500" />}
                </div>
                <Progress
                  percent={percent}
                  strokeColor={getProgressColor()}
                  showInfo={false}
                  size="small"
                />
              </div>
            ) : (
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
