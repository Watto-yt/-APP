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

interface AddRecordProps {
  onSuccess?: () => void
}

interface CascaderOption {
  value: number
  label: string
  children?: CascaderOption[]
}

const AddRecord: React.FC<AddRecordProps> = ({ onSuccess }) => {
  const [form] = Form.useForm()
  const [submitting, setSubmitting] = useState(false)
  const [recordType, setRecordType] = useState<'expense' | 'income'>('expense')
  const { categories, loadCategories, triggerRefresh } = useAppStore()

  useEffect(() => {
    if (categories.length === 0) {
      loadCategories()
    }
  }, [])

  const filteredCategories = categories.filter(c => c.type === recordType)

  const getCascaderOptions = (): CascaderOption[] => {
    return filteredCategories.map((cat: CategoryWithSubs) => ({
      value: cat.id,
      label: `${cat.icon} ${cat.name}`,
      children: cat.sub_categories.map((sub: SubCategory) => ({
        value: sub.id,
        label: sub.name
      }))
    }))
  }

  const handleSubmit = async (values: {
    amount: number
    categoryPath: [number, number?]
    date: Dayjs
    note?: string
  }) => {
    setSubmitting(true)
    try {
      const [categoryId, subCategoryId] = values.categoryPath
      await window.electronAPI.addRecord({
        type: recordType,
        amount: values.amount,
        category_id: categoryId,
        sub_category_id: subCategoryId ?? null,
        date: values.date.format('YYYY-MM-DD'),
        note: values.note || ''
      })
      message.success(recordType === 'expense' ? '记账成功！' : '记录收入成功！')
      form.resetFields()
      form.setFieldsValue({ date: dayjs() })
      triggerRefresh()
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
      <BudgetCard />
      <SummaryCards />
      <Card bordered={false} className="max-w-lg mx-auto">
        <Form
        form={form}
        layout="vertical"
        onFinish={handleSubmit}
        initialValues={{
          date: dayjs()
        }}
        size="large"
      >
        {/* 收支类型切换 */}
        <Segmented
          block
          size="large"
          value={recordType}
          onChange={val => {
            setRecordType(val as 'expense' | 'income')
            form.resetFields(['categoryPath'])
          }}
          options={[
            { label: '💰 支出', value: 'expense' },
            { label: '💵 收入', value: 'income' }
          ]}
          className="!mb-6"
        />

        {/* 金额 */}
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
            precision={2}
            min={0.01}
            max={999999.99}
            prefix="¥"
            addonAfter="元"
          />
        </Form.Item>

        {/* 分类（级联选择） */}
        <Form.Item
          name="categoryPath"
          label="📂 支出分类"
          rules={[{ required: true, message: '请选择分类' }]}
        >
          <Cascader
            options={getCascaderOptions()}
            placeholder="选择一级大类 → 二级小类"
            changeOnSelect
          />
        </Form.Item>

        {/* 日期 */}
        <Form.Item
          name="date"
          label="📅 日期"
          rules={[{ required: true, message: '请选择日期' }]}
        >
          <DatePicker
            className="w-full"
            format="YYYY-MM-DD"
            allowClear={false}
            maxDate={dayjs()}
          />
        </Form.Item>

        {/* 备注 */}
        <Form.Item name="note" label="📝 备注（可选）">
          <Input.TextArea
            placeholder="买什么了？记一笔方便以后查看..."
            rows={3}
            maxLength={200}
            showCount
          />
        </Form.Item>

        {/* 按钮 */}
        <Form.Item className="!mb-0">
          <div className="flex gap-3">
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
