/**
 * 记账表单页 —— 用户在这里记录每一笔支出或收入
 *
 * 【页面组成】
 * - 上方：预算卡片（BudgetCard，显示当月预算使用情况）+ 汇总卡片（SummaryCards，今日/本周/本月统计）
 * - 下方：记账表单（收支类型切换、金额输入、分类选择、日期、备注）
 *
 * 【提交流程】
 * 1. 用户填写表单（金额必填、分类必填、日期默认今天）
 * 2. 点击"记录"按钮 → 校验表单
 * 3. 校验通过 → 调用 Electron API 写入数据
 * 4. 写入成功 → 重置表单、触发全局刷新、调用 onSuccess 回调（切换到账单列表 tab）
 *
 * 【与其他组件的关系】
 * - 接收 onSuccess 回调 prop：记账成功后通知父组件（通常是 App.tsx 的 Tab 切换逻辑）
 * - 调用 triggerRefresh()：让其他页面（账单列表、统计）自动刷新数据
 */
import React, { useEffect, useState } from 'react'
import {
  Form,
  InputNumber,
  Select,
  DatePicker,
  Input,
  Button,
  message,
  Card,
  Cascader,
  Segmented
} from 'antd'
import { SaveOutlined, ClearOutlined } from '@ant-design/icons'
import dayjs, { Dayjs } from 'dayjs'
import { useAppStore } from '../store/useAppStore'
import BudgetCard from '../components/BudgetCard'
import SummaryCards from '../components/SummaryCards'
import type { CategoryWithSubs, SubCategory } from '../types'

/**
 * AddRecord 组件的 Props
 * onSuccess: 记账成功后触发的回调，通常用于让父组件切换到"账单列表"tab
 */
interface AddRecordProps {
  onSuccess?: () => void
}

/** Cascader 选项的数据结构 */
interface CascaderOption {
  value: number
  label: string
  children?: CascaderOption[]
}

const AddRecord: React.FC<AddRecordProps> = ({ onSuccess }) => {
  const [form] = Form.useForm()
  const [submitting, setSubmitting] = useState(false) // 提交中状态，防止重复点击
  // recordType 控制当前是记支出还是记收入，切换时会清空已选的分类
  const [recordType, setRecordType] = useState<'expense' | 'income'>('expense')
  const { categories, loadCategories, triggerRefresh } = useAppStore()

  // 首次加载时如果没有分类数据，从后端获取
  useEffect(() => {
    if (categories.length === 0) {
      loadCategories()
    }
  }, [])

  // 根据当前的 recordType（支出/收入）过滤分类列表
  // 支出时只显示支出大类，收入时只显示收入大类
  const filteredCategories = categories.filter(c => c.type === recordType)

  /**
   * 将分类数据转换为 Ant Design Cascader（级联选择器）所需的格式
   *
   * 与 RecordList 中的 getCascaderOptions 逻辑相同：
   * 把 store 中的 CategoryWithSubs[] 转成 { value, label, children }[] 格式。
   *
   * 区别：这里只转换当前 recordType 对应的分类（支出或收入），
   * 防止用户选到不匹配的分类（如记支出时选了收入分类）。
   *
   * @returns Cascader 兼容的选项数组
   */
  const getCascaderOptions = (): CascaderOption[] => {
    return filteredCategories.map((cat: CategoryWithSubs) => ({
      value: cat.id,                        // 一级分类 ID
      label: `${cat.icon} ${cat.name}`,     // 例如 "🍽️ 餐饮饮食"
      children: cat.sub_categories.map((sub: SubCategory) => ({
        value: sub.id,                      // 二级分类 ID
        label: sub.name                     // 例如 "早餐"
      }))
    }))
  }

  /**
   * 提交记账表单
   *
   * 完整流程分 6 步：
   * 1. 校验表单 —— Ant Design Form 自动根据 rules 检查必填项和格式
   * 2. 构造数据 —— 从 categoryPath 中解构出 category_id 和 sub_category_id
   *    - categoryPath 是一个 [一级ID, 二级ID?] 的数组
   *    - 用户只选一级分类时，subCategoryId 为 undefined，存入时转为 null
   * 3. 调用 API —— window.electronAPI.addRecord() 写入数据文件
   * 4. 重置表单 —— resetFields() 清空所有输入项
   *    然后 setFieldsValue({ date: dayjs() }) 把日期重置为"今天"
   * 5. 触发刷新 —— triggerRefresh() 让 store 的 refreshTrigger +1，
   *    其他监听了 refreshTrigger 的组件（账单列表、统计页）会自动重新加载数据
   * 6. 回调 onSuccess —— 通知父组件记账成功，通常是切换到账单列表 tab
   *
   * @param values - 表单提交的值，由 Ant Design Form 自动收集并传入
   */
  const handleSubmit = async (values: {
    amount: number
    categoryPath: [number, number?]
    date: Dayjs
    note?: string
  }) => {
    setSubmitting(true)
    try {
      // 解构级联选择器的值：[一级分类ID, 二级分类ID（可选）]
      const [categoryId, subCategoryId] = values.categoryPath
      // 调用 Electron 主进程 API 写入记录
      await window.electronAPI.addRecord({
        type: recordType,
        amount: values.amount,
        category_id: categoryId,
        // 如果用户只选了一级分类未选二级，subCategoryId 为 undefined，存 null
        sub_category_id: subCategoryId ?? null,
        date: values.date.format('YYYY-MM-DD'), // dayjs → 字符串 "2026-07-05"
        note: values.note || ''
      })
      message.success(recordType === 'expense' ? '记账成功！' : '记录收入成功！')
      // 重置表单：清空所有字段
      form.resetFields()
      // 重置后把日期重新设为今天（resetFields 会清空日期）
      form.setFieldsValue({ date: dayjs() })
      // 触发全局数据刷新
      triggerRefresh()
      // 通知父组件（通常是 App.tsx），让其切换到账单列表 tab
      onSuccess?.()
    } catch (err) {
      console.error('Failed to add record:', err)
      message.error('记录失败，请重试')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div>
      {/* 预算卡片：显示当月预算使用进度 */}
      <BudgetCard />
      {/* 汇总卡片：今日/本周/本月支出统计 */}
      <SummaryCards />

      {/* ========== 记账表单 ==========
          max-w-lg：最大宽度限制，在宽屏幕上不会拉伸得过宽
          mx-auto：水平居中 */}
      <Card bordered={false} className="max-w-lg mx-auto">
        <Form
        form={form}
        layout="vertical"    // 标签在输入框上方
        onFinish={handleSubmit} // 表单提交时触发 handleSubmit
        initialValues={{
          date: dayjs()       // 日期默认为今天
        }}
        size="large"
      >
        {/* ========== 收支类型切换 ==========
            支出/收入 二选一，使用 Segmented 分段控制器（类似 iOS 的分段选择器）
            切换时：resetFields(['categoryPath']) 清空已选的分类。
            这是必要的 —— 因为支出和收入的分类列表不同，如果不清空，
            用户先选了支出分类再切换到收入，会导致分类值不匹配 */}
        <Segmented
          block
          size="large"
          value={recordType}
          onChange={val => {
            setRecordType(val as 'expense' | 'income')
            // 切换收支类型时清空分类选择，防止分类不匹配
            form.resetFields(['categoryPath'])
          }}
          options={[
            { label: '💰 支出', value: 'expense' },
            { label: '💵 收入', value: 'income' }
          ]}
          className="!mb-6"
        />

        {/* ========== 金额输入 ========== */}
        <Form.Item
          name="amount"
          label="💰 金额（元）"
          rules={[
            { required: true, message: '请输入金额' },
            {
              type: 'number',
              min: 0.01,
              message: '金额必须大于 0'
            }
          ]}
        >
          <InputNumber
            className="w-full"
            placeholder="花了多少钱？"
            precision={2}    // 保留 2 位小数
            min={0.01}       // 最小 0.01 元
            max={999999.99}  // 最大约 100 万元
            prefix="¥"       // 前缀显示 ¥ 符号
            addonAfter="元"   // 后缀显示"元"
          />
        </Form.Item>

        {/* ========== 分类选择（级联） ==========
            二级级联选择器：先选一级大类（如"餐饮饮食"），再选二级小类（如"早餐"）。
            changeOnSelect 允许用户只选一级就完成选择（二级可选）。 */}
        <Form.Item
          name="categoryPath"
          label="📂 支出分类"
          rules={[{ required: true, message: '请选择分类' }]}
        >
          <Cascader
            options={getCascaderOptions()}
            placeholder="选择一级大类 → 二级小类"
            changeOnSelect // 允许用户只选一级分类就关闭下拉（二级分类可选）
          />
        </Form.Item>

        {/* ========== 日期选择 ========== */}
        <Form.Item
          name="date"
          label="📅 日期"
          rules={[{ required: true, message: '请选择日期' }]}
        >
          <DatePicker
            className="w-full"
            format="YYYY-MM-DD"
            allowClear={false}      // 不允许清空日期（必须有日期）
            maxDate={dayjs()}       // 最大日期为今天（不能记未来的账）
          />
        </Form.Item>

        {/* ========== 备注（可选） ========== */}
        <Form.Item name="note" label="📝 备注（可选）">
          <Input.TextArea
            placeholder="买什么了？记一笔方便以后查看..."
            rows={3}
            maxLength={200}  // 最多 200 个字
            showCount        // 右下角显示字数统计
          />
        </Form.Item>

        {/* ========== 操作按钮 ========== */}
        <Form.Item className="!mb-0">
          <div className="flex gap-3">
            {/* 记录按钮：提交表单，loading 状态防止重复点击 */}
            <Button
              type="primary"
              htmlType="submit"
              icon={<SaveOutlined />}
              loading={submitting}
              className="flex-1"
              size="large"
            >
              记录
            </Button>
            {/* 重置按钮：清空所有输入，日期重置为今天 */}
            <Button
              icon={<ClearOutlined />}
              onClick={() => {
                form.resetFields()
                form.setFieldsValue({ date: dayjs() })
              }}
              size="large"
            >
              重置
            </Button>
          </div>
        </Form.Item>
      </Form>
      </Card>
    </div>
  )
}

export default AddRecord
