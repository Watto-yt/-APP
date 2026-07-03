import React, { useEffect, useCallback, useState } from 'react'
import {
  Table,
  Input,
  Select,
  DatePicker,
  Tag,
  Space,
  Popconfirm,
  Button,
  Modal,
  Form,
  InputNumber,
  Cascader,
  Segmented,
  message,
  Card,
  Empty
} from 'antd'
import {
  SearchOutlined,
  DeleteOutlined,
  EditOutlined,
  ReloadOutlined,
  FilterOutlined,
  DownloadOutlined,
  ClearOutlined
} from '@ant-design/icons'
import dayjs, { Dayjs } from 'dayjs'
import { useAppStore } from '../store/useAppStore'
import type {
  RecordWithCategory,
  CategoryWithSubs,
  SubCategory
} from '../types'
import type { ColumnsType } from 'antd/es/table'

const { RangePicker } = DatePicker

const RecordList: React.FC = () => {
  const {
    categories,
    records,
    loadingRecords,
    filter,
    loadRecords,
    loadCategories,
    setFilter
  } = useAppStore()
  const refreshTrigger = useAppStore(s => s.refreshTrigger)

  // 高级筛选
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [dateRange, setDateRange] = useState<[Dayjs, Dayjs] | null>(null)
  const [amountRange, setAmountRange] = useState<{ min?: number; max?: number }>({})

  useEffect(() => {
    if (categories.length === 0) {
      loadCategories()
    }
    loadRecords()
  }, [refreshTrigger])

  const handleRefresh = useCallback(() => {
    loadRecords()
  }, [loadRecords])

  // 翻页
  const handlePageChange = (page: number, pageSize: number) => {
    setFilter({ page, pageSize })
    loadRecords({ ...filter, page, pageSize })
  }

  // 分类筛选
  const handleCategoryFilter = (categoryId: number | undefined) => {
    setFilter({ category_id: categoryId, page: 1 })
    loadRecords({ ...filter, category_id: categoryId, page: 1 })
  }

  // 关键词搜索（防抖在 Table 的 onSearch 中处理）
  const handleSearch = (keyword: string) => {
    setFilter({ keyword: keyword || undefined, page: 1 })
    loadRecords({ ...filter, keyword: keyword || undefined, page: 1 })
  }

  // 删除记录
  const handleDelete = async (id: number) => {
    try {
      await window.electronAPI.deleteRecord(id)
      message.success('已删除')
      handleRefresh()
    } catch (err) {
      console.error('Failed to delete record:', err)
      message.error('删除失败')
    }
  }

  // 编辑模态框
  const [editModalOpen, setEditModalOpen] = React.useState(false)
  const [editingRecord, setEditingRecord] = React.useState<RecordWithCategory | null>(null)
  const [editForm] = Form.useForm()

  const handleEdit = (record: RecordWithCategory) => {
    setEditingRecord(record)
    editForm.setFieldsValue({
      type: record.type,
      amount: record.amount,
      categoryPath: record.sub_category_id
        ? [record.category_id, record.sub_category_id]
        : [record.category_id],
      date: dayjs(record.date),
      note: record.note
    })
    setEditModalOpen(true)
  }

  const handleEditSubmit = async () => {
    try {
      const values = await editForm.validateFields()
      const [categoryId, subCategoryId] = values.categoryPath
      await window.electronAPI.updateRecord(editingRecord!.id, {
        type: values.type ?? editingRecord!.type,
        amount: values.amount,
        category_id: categoryId,
        sub_category_id: subCategoryId ?? null,
        date: values.date.format('YYYY-MM-DD'),
        note: values.note || ''
      })
      message.success('已更新')
      setEditModalOpen(false)
      handleRefresh()
    } catch (err) {
      console.error('Failed to update record:', err)
    }
  }

  // 级联选择器选项
  const getCascaderOptions = () => {
    return categories.map((cat: CategoryWithSubs) => ({
      value: cat.id,
      label: `${cat.icon} ${cat.name}`,
      children: cat.sub_categories.map((sub: SubCategory) => ({
        value: sub.id,
        label: sub.name
      }))
    }))
  }

  // 金额格式化
  const formatAmount = (amount: number) =>
    `¥${amount.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

  // 表格列定义
  const columns: ColumnsType<RecordWithCategory> = [
    {
      title: '类型',
      dataIndex: 'type',
      key: 'type',
      width: 70,
      filters: [
        { text: '支出', value: 'expense' },
        { text: '收入', value: 'income' }
      ],
      onFilter: (value, record) => record.type === value,
      render: (type: string) =>
        type === 'expense' ? (
          <Tag color="red">支出</Tag>
        ) : (
          <Tag color="green">收入</Tag>
        )
    },
    {
      title: '金额',
      dataIndex: 'amount',
      key: 'amount',
      width: 130,
      sorter: (a, b) => a.amount - b.amount,
      render: (amount: number, record: RecordWithCategory) => (
        <span className={`text-lg font-semibold ${record.type === 'expense' ? 'text-red-500' : 'text-green-500'}`}>
          {record.type === 'expense' ? '-' : '+'}{formatAmount(amount)}
        </span>
      )
    },
    {
      title: '一级分类',
      dataIndex: 'category_name',
      key: 'category_name',
      width: 130,
      filters: categories.map(c => ({ text: `${c.icon} ${c.name}`, value: c.id })),
      onFilter: (value, record) => record.category_id === value,
      render: (_: string, record: RecordWithCategory) => (
        <Tag color="blue" className="text-sm">
          {record.category_icon} {record.category_name}
        </Tag>
      )
    },
    {
      title: '二级分类',
      dataIndex: 'sub_category_name',
      key: 'sub_category_name',
      width: 120,
      render: (name: string | null) =>
        name ? <Tag color="cyan">{name}</Tag> : <span className="text-gray-400">—</span>
    },
    {
      title: '日期',
      dataIndex: 'date',
      key: 'date',
      width: 120,
      sorter: (a, b) => a.date.localeCompare(b.date),
      defaultSortOrder: 'descend',
      render: (date: string) => (
        <span className="text-gray-600">{date}</span>
      )
    },
    {
      title: '备注',
      dataIndex: 'note',
      key: 'note',
      ellipsis: true,
      render: (note: string) =>
        note ? (
          <span className="text-gray-500" title={note}>
            {note}
          </span>
        ) : (
          <span className="text-gray-300">—</span>
        )
    },
    {
      title: '操作',
      key: 'actions',
      width: 120,
      render: (_: unknown, record: RecordWithCategory) => (
        <Space size="small">
          <Button
            type="link"
            size="small"
            icon={<EditOutlined />}
            onClick={() => handleEdit(record)}
          >
            编辑
          </Button>
          <Popconfirm
            title="确认删除这条记录？"
            description="删除后无法恢复"
            onConfirm={() => handleDelete(record.id)}
            okText="确认删除"
            cancelText="取消"
            okButtonProps={{ danger: true }}
          >
            <Button
              type="link"
              danger
              size="small"
              icon={<DeleteOutlined />}
            >
              删除
            </Button>
          </Popconfirm>
        </Space>
      )
    }
  ]

  return (
    <div>
      {/* 筛选区 */}
      <Card bordered={false} className="!mb-4" bodyStyle={{ padding: '12px 16px' }}>
        <div className="space-y-3">
          <div className="flex flex-wrap gap-3 items-center">
            <Input.Search
              placeholder="搜索备注、分类..."
              allowClear
              onSearch={handleSearch}
              className="w-56"
              prefix={<SearchOutlined className="text-gray-400" />}
            />
            <Select
              placeholder="筛选一级分类"
              allowClear
              className="w-44"
              options={categories.map(c => ({
                value: c.id,
                label: `${c.icon} ${c.name}`
              }))}
              onChange={handleCategoryFilter}
            />
            <div className="flex-1" />
            <Button
              icon={<FilterOutlined />}
              onClick={() => setShowAdvanced(!showAdvanced)}
              type={showAdvanced ? 'primary' : 'default'}
            >
              高级筛选
            </Button>
            <Button
              icon={<DownloadOutlined />}
              onClick={async () => {
                const result = await window.electronAPI.exportRecords(
                  filter.year,
                  filter.month
                )
                if (result.success) {
                  message.success(`已导出 ${result.count} 条记录`)
                } else if (result.reason !== 'canceled') {
                  message.error('导出失败')
                }
              }}
            >
              导出 CSV
            </Button>
            <Button
              icon={<ReloadOutlined />}
              onClick={handleRefresh}
              loading={loadingRecords}
            >
              刷新
            </Button>
          </div>

          {/* 高级筛选面板 */}
          {showAdvanced && (
            <div className="flex flex-wrap gap-3 items-center pt-2 border-t border-gray-100">
              <div className="flex items-center gap-2">
                <span className="text-sm text-gray-500 whitespace-nowrap">日期范围：</span>
                <RangePicker
                  value={dateRange as any}
                  onChange={(dates) => {
                    setDateRange(dates as [Dayjs, Dayjs] | null)
                    if (dates && dates[0] && dates[1]) {
                      setFilter({
                        dateFrom: dates[0].format('YYYY-MM-DD'),
                        dateTo: dates[1].format('YYYY-MM-DD'),
                        page: 1
                      })
                      loadRecords({
                        ...filter,
                        dateFrom: dates[0].format('YYYY-MM-DD'),
                        dateTo: dates[1].format('YYYY-MM-DD'),
                        page: 1
                      })
                    } else {
                      setFilter({ dateFrom: undefined, dateTo: undefined, page: 1 })
                      loadRecords({ ...filter, dateFrom: undefined, dateTo: undefined, page: 1 })
                    }
                  }}
                  format="YYYY-MM-DD"
                  size="small"
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm text-gray-500 whitespace-nowrap">金额范围：</span>
                <InputNumber
                  placeholder="最低"
                  min={0}
                  size="small"
                  className="w-24"
                  value={amountRange.min}
                  onChange={v => setAmountRange(prev => ({ ...prev, min: v ?? undefined }))}
                />
                <span className="text-gray-400">—</span>
                <InputNumber
                  placeholder="最高"
                  min={0}
                  size="small"
                  className="w-24"
                  value={amountRange.max}
                  onChange={v => setAmountRange(prev => ({ ...prev, max: v ?? undefined }))}
                />
                <Button
                  size="small"
                  type="primary"
                  onClick={() => {
                    setFilter({ amountMin: amountRange.min, amountMax: amountRange.max, page: 1 })
                    loadRecords({ ...filter, amountMin: amountRange.min, amountMax: amountRange.max, page: 1 })
                  }}
                >
                  确定
                </Button>
              </div>
              <Button
                size="small"
                icon={<ClearOutlined />}
                onClick={() => {
                  setDateRange(null)
                  setAmountRange({})
                  setFilter({
                    dateFrom: undefined,
                    dateTo: undefined,
                    amountMin: undefined,
                    amountMax: undefined,
                    keyword: undefined,
                    category_id: undefined,
                    page: 1
                  })
                  loadRecords({
                    dateFrom: undefined,
                    dateTo: undefined,
                    amountMin: undefined,
                    amountMax: undefined,
                    keyword: undefined,
                    category_id: undefined,
                    page: 1
                  })
                  setShowAdvanced(false)
                }}
              >
                清除所有筛选
              </Button>
            </div>
          )}
        </div>
      </Card>

      {/* 表格 */}
      <Card bordered={false}>
        {!records || records.data.length === 0 ? (
          <Empty
            description="暂无记录，快去记一笔吧！"
            className="py-12"
          />
        ) : (
          <Table
            dataSource={records?.data ?? []}
            columns={columns}
            rowKey="id"
            loading={loadingRecords}
            size="middle"
            pagination={{
              current: records?.page ?? 1,
              pageSize: records?.pageSize ?? 20,
              total: records?.total ?? 0,
              showSizeChanger: true,
              showQuickJumper: true,
              showTotal: (total) => `共 ${total} 条记录`,
              pageSizeOptions: ['10', '20', '50', '100'],
              onChange: handlePageChange
            }}
            scroll={{ x: 700 }}
          />
        )}
      </Card>

      {/* 编辑模态框 */}
      <Modal
        title="编辑记录"
        open={editModalOpen}
        onOk={handleEditSubmit}
        onCancel={() => setEditModalOpen(false)}
        okText="保存"
        cancelText="取消"
        destroyOnClose
      >
        <Form form={editForm} layout="vertical" className="mt-4">
          <Form.Item name="type" label="类型">
            <Segmented
              block
              options={[
                { label: '支出', value: 'expense' },
                { label: '收入', value: 'income' }
              ]}
            />
          </Form.Item>
          <Form.Item
            name="amount"
            label="金额"
            rules={[{ required: true, message: '请输入金额' }]}
          >
            <InputNumber
              className="w-full"
              precision={2}
              min={0.01}
              prefix="¥"
            />
          </Form.Item>
          <Form.Item
            name="categoryPath"
            label="分类"
            rules={[{ required: true, message: '请选择分类' }]}
          >
            <Cascader
              options={editForm.getFieldValue('type') === 'income'
                ? categories.filter(c => c.type === 'income').map(cat => ({
                    value: cat.id,
                    label: `${cat.icon} ${cat.name}`,
                    children: cat.sub_categories.map(sub => ({ value: sub.id, label: sub.name }))
                  }))
                : categories.filter(c => c.type === 'expense').map(cat => ({
                    value: cat.id,
                    label: `${cat.icon} ${cat.name}`,
                    children: cat.sub_categories.map(sub => ({ value: sub.id, label: sub.name }))
                  }))
              }
              placeholder="选择分类"
            />
          </Form.Item>
          <Form.Item
            name="date"
            label="日期"
            rules={[{ required: true, message: '请选择日期' }]}
          >
            <DatePicker className="w-full" format="YYYY-MM-DD" />
          </Form.Item>
          <Form.Item name="note" label="备注">
            <Input.TextArea rows={2} maxLength={200} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  )
}

export default RecordList
