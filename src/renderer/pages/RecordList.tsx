/**
 * 账单记录列表页 —— 全项目最复杂的页面
 *
 * 【功能一览】
 * - 查看所有账单记录（支出 + 收入），以表格形式展示
 * - 筛选：按关键词搜索、按一级分类过滤、高级筛选（日期范围、金额范围）
 * - 排序：可按金额、日期排序
 * - 分页：支持 10/20/50/100 条每页，可快速跳转页码
 * - 编辑：点击"编辑"按钮弹出模态框，修改记录的金额、分类、日期、备注等信息
 * - 删除：点击"删除"按钮，弹出确认框后删除记录
 * - CSV 导出：将当前筛选条件下的记录导出为 CSV 文件（Excel 可直接打开）
 * - 刷新：重新加载数据
 *
 * 【数据流】
 * 组件从 Zustand store 中读取 records（分页数据）、categories（分类列表）、filter（筛选条件）。
 * 用户操作 → 更新 filter 状态 → 调用 loadRecords 重新请求数据 → 表格刷新。
 */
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
  // refreshTrigger 是一个递增的数字，其他组件（如记账页）在新增记录后会触发它 +1，
  // 这个 useEffect 监听到它变化后就会重新加载数据，实现跨组件的数据同步
  const refreshTrigger = useAppStore(s => s.refreshTrigger)

  // ========== 高级筛选状态 ==========
  // showAdvanced：控制高级筛选面板的展开/收起
  const [showAdvanced, setShowAdvanced] = useState(false)
  // dateRange：日期范围选择器的值，[开始日期, 结束日期]
  const [dateRange, setDateRange] = useState<[Dayjs, Dayjs] | null>(null)
  // amountRange：金额范围，min 是最低金额，max 是最高金额
  const [amountRange, setAmountRange] = useState<{ min?: number; max?: number }>({})

  // 页面初始化 & 每当 refreshTrigger 变化时重新加载数据
  // 依赖 refreshTrigger：当其他组件（如记账页）新增记录后会触发 refreshTrigger +1，
  // 这个 effect 检测到变化就会自动重新加载，无需手动刷新
  useEffect(() => {
    if (categories.length === 0) {
      loadCategories() // 首次加载时获取分类列表
    }
    loadRecords() // 加载账单记录
  }, [refreshTrigger])

  /**
   * 刷新 —— 重新加载当前页的记录数据
   * 通常在删除、编辑保存后调用，确保表格显示最新数据
   */
  const handleRefresh = useCallback(() => {
    loadRecords()
  }, [loadRecords])

  /**
   * 翻页处理
   * 用户切换页码或修改每页条数时触发。
   * 流程：更新 store 中的 page 和 pageSize → 立即用新参数加载数据
   *
   * @param page - 目标页码（从 1 开始）
   * @param pageSize - 每页显示条数（如 10、20、50）
   */
  const handlePageChange = (page: number, pageSize: number) => {
    setFilter({ page, pageSize })
    loadRecords({ ...filter, page, pageSize })
  }

  /**
   * 分类筛选 —— 按一级分类过滤账单
   * 用户在下拉选择框中选择某个一级分类后触发。
   * 注意：筛选条件变化时必须把 page 重置为 1，否则可能显示空白页
   *
   * @param categoryId - 选中的一级分类 ID，undefined 表示"全部"（清除筛选）
   */
  const handleCategoryFilter = (categoryId: number | undefined) => {
    setFilter({ category_id: categoryId, page: 1 })
    loadRecords({ ...filter, category_id: categoryId, page: 1 })
  }

  /**
   * 关键词搜索 —— 在记录备注和分类名中搜索
   * 用户输入关键词后按回车或点击搜索图标时触发。
   * 同样需要把 page 重置为 1，从第一页开始展示搜索结果。
   * 注意：这里没有做防抖，因为 Ant Design 的 Input.Search 本身会在用户按回车时才触发 onSearch
   *
   * @param keyword - 搜索关键词，空字符串表示清除搜索
   */
  const handleSearch = (keyword: string) => {
    setFilter({ keyword: keyword || undefined, page: 1 })
    loadRecords({ ...filter, keyword: keyword || undefined, page: 1 })
  }

  /**
   * 删除记录
   * 调用 Electron 主进程的 deleteRecord API 删除指定记录。
   * 删除成功后弹出提示并刷新列表。
   *
   * @param id - 要删除的记录 ID
   */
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

  // ========== 编辑模态框相关状态 ==========
  // editModalOpen：控制编辑弹窗的显示/隐藏
  const [editModalOpen, setEditModalOpen] = React.useState(false)
  // editingRecord：当前正在编辑的记录对象，用于表单回填
  const [editingRecord, setEditingRecord] = React.useState<RecordWithCategory | null>(null)
  // editForm：Ant Design 表单实例，用于获取和校验表单数据
  const [editForm] = Form.useForm()

  /**
   * 打开编辑模态框并回填表单数据
   *
   * 表单回填逻辑：
   * - type：记录类型（expense/income），控制后续分类选项的过滤
   * - amount：金额
   * - categoryPath：级联选择器的值。
   *   如果记录有二级分类（sub_category_id 不为空），则值为 [一级分类ID, 二级分类ID]；
   *   如果只有一级分类，则值为 [一级分类ID]
   * - date：日期，字符串转 dayjs 对象
   * - note：备注
   *
   * @param record - 要编辑的记录对象
   */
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

  /**
   * 提交编辑表单
   *
   * 流程：
   * 1. validateFields() 校验表单（必填项、金额格式等）
   * 2. 从 categoryPath 数组中解构出一级分类 ID 和二级分类 ID
   *    categoryPath 是一个 [一级ID, 二级ID?] 的数组，只有选择了一级分类时长度为 1
   * 3. 调用 Electron API 的 updateRecord 更新记录
   * 4. 成功后关闭模态框、刷新列表
   * 5. 如果校验失败（如未填金额），Ant Design 会自动在表单下方显示错误提示
   */
  const handleEditSubmit = async () => {
    try {
      const values = await editForm.validateFields()
      // 解构级联选择器的值：第一个是 category_id（一级分类），第二个是 sub_category_id（二级分类，可选）
      const [categoryId, subCategoryId] = values.categoryPath
      await window.electronAPI.updateRecord(editingRecord!.id, {
        type: values.type ?? editingRecord!.type,
        amount: values.amount,
        category_id: categoryId,
        // 如果用户只选了一级分类没选二级，subCategoryId 为 undefined，存为 null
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

  /**
   * 将 store 中的分类数据转换为 Ant Design Cascader（级联选择器）需要的格式
   *
   * Cascader 要求的数据格式：
   * [
   *   {
   *     value: 一级分类ID,
   *     label: "图标 分类名",       // 如 "🍽️ 餐饮饮食"
   *     children: [
   *       { value: 二级分类ID, label: "二级分类名" },  // 如 { value: 1, label: "早餐" }
   *       ...
   *     ]
   *   },
   *   ...
   * ]
   *
   * @returns Cascader 所需的选项数组
   */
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

  /**
   * 金额格式化函数
   *
   * toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) 的作用：
   * - 按照中文地区的数字格式显示，例如 1234.5 会显示为 "1,234.50"
   * - minimumFractionDigits: 2 —— 至少保留 2 位小数（整数会补 .00）
   * - maximumFractionDigits: 2 —— 最多保留 2 位小数（超过 2 位会四舍五入）
   * - 前缀加上 ¥ 符号，表示人民币
   *
   * @param amount - 金额数值
   * @returns 格式化后的金额字符串，如 "¥1,234.56"
   */
  const formatAmount = (amount: number) =>
    `¥${amount.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

  /**
   * 表格列定义
   *
   * 每一列的关键配置说明：
   * - type 列：用 Tag 组件展示，"支出"显示红色标签，"收入"显示绿色标签，直观区分
   * - 金额列：支出显示 "-¥xxx"（红色），收入显示 "+¥xxx"（绿色），右对齐并加粗
   * - 一级分类列：带图标的蓝色标签，支持 Ant Design 表格内置的列筛选（dropdown 勾选）
   * - 二级分类列：青色标签，没有二级分类时显示灰色 "—"
   * - 日期列：支持排序，默认按日期降序（最新的在最上面）
   * - 备注列：超长文本自动省略（ellipsis），鼠标悬停显示完整内容
   * - 操作列：编辑按钮 + 删除按钮（带二次确认弹窗）
   */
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
      // 支出显示红色 Tag，收入显示绿色 Tag —— 颜色语义：红色=花钱，绿色=进账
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
      // 金额列：支出红色、收入绿色，前面加 - 或 + 前缀，加粗显示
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
      // Ant Design 表格内置的列筛选器，在列头显示一个漏斗图标，点击后下拉勾选分类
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
      // 二级分类可选，如果没有选二级分类，显示灰色 "—"
      render: (name: string | null) =>
        name ? <Tag color="cyan">{name}</Tag> : <span className="text-gray-400">—</span>
    },
    {
      title: '日期',
      dataIndex: 'date',
      key: 'date',
      width: 120,
      sorter: (a, b) => a.date.localeCompare(b.date),
      defaultSortOrder: 'descend', // 默认按日期降序排列，最新的记录在最上面
      render: (date: string) => (
        <span className="text-gray-600">{date}</span>
      )
    },
    {
      title: '备注',
      dataIndex: 'note',
      key: 'note',
      ellipsis: true, // 备注过长时自动截断显示 "..."
      render: (note: string) =>
        note ? (
          // title 属性：鼠标悬停时显示完整备注内容（Tooltip 效果）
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
          {/* Popconfirm：Ant Design 的"点击后弹出确认框"组件，防止误删 */}
          <Popconfirm
            title="确认删除这条记录？"
            description="删除后无法恢复"
            onConfirm={() => handleDelete(record.id)}
            okText="确认删除"
            cancelText="取消"
            okButtonProps={{ danger: true }} // 确认按钮为红色危险样式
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
      {/* ========== 筛选区 ==========
          包含：关键词搜索、分类下拉筛选、高级筛选开关、CSV 导出、刷新按钮
          筛选管道模式：每次筛选条件变化 → 更新 store 的 filter → 立即调用 loadRecords 重新加载数据
          这样保证筛选条件与显示数据始终同步 */}
      <Card bordered={false} className="!mb-4" bodyStyle={{ padding: '12px 16px' }}>
        <div className="space-y-3">
          {/* 第一行：基础筛选 + 操作按钮 */}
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
              allowClear // 允许清除选择，恢复显示全部
              className="w-44"
              options={categories.map(c => ({
                value: c.id,
                label: `${c.icon} ${c.name}`
              }))}
              onChange={handleCategoryFilter}
            />
            {/* flex-1 占位，把后面的按钮推到右边 */}
            <div className="flex-1" />
            <Button
              icon={<FilterOutlined />}
              onClick={() => setShowAdvanced(!showAdvanced)}
              type={showAdvanced ? 'primary' : 'default'} // 激活时高亮显示
            >
              高级筛选
            </Button>
            {/* CSV 导出按钮 */}
            <Button
              icon={<DownloadOutlined />}
              onClick={async () => {
                // 调用 Electron 主进程的导出 API，传入当前筛选的年月
                // 主进程会弹出"保存文件"对话框让用户选择保存位置
                const result = await window.electronAPI.exportRecords(
                  filter.year,
                  filter.month
                )
                if (result.success) {
                  message.success(`已导出 ${result.count} 条记录`)
                } else if (result.reason !== 'canceled') {
                  // result.reason === 'canceled' 表示用户在保存对话框中点了取消，
                  // 这是正常行为，不需要显示错误提示
                  // 只有在真正出错时才提示"导出失败"
                  message.error('导出失败')
                }
              }}
            >
              导出 CSV
            </Button>
            <Button
              icon={<ReloadOutlined />}
              onClick={handleRefresh}
              loading={loadingRecords} // 加载中时按钮显示转圈动画
            >
              刷新
            </Button>
          </div>

          {/* ========== 高级筛选面板 ==========
              仅在点击"高级筛选"按钮后展开。
              包含两个筛选维度：
              1. 日期范围 —— 通过 RangePicker 选择起止日期，过滤该时间段内的记录
              2. 金额范围 —— 输入最低金额和最高金额，过滤金额在区间内的记录
              "清除所有筛选"按钮会重置所有筛选条件（包括基础筛选和高级筛选），并收起面板 */}
          {showAdvanced && (
            <div className="flex flex-wrap gap-3 items-center pt-2 border-t border-gray-100">
              {/* 日期范围筛选 */}
              <div className="flex items-center gap-2">
                <span className="text-sm text-gray-500 whitespace-nowrap">日期范围：</span>
                <RangePicker
                  value={dateRange as any}
                  onChange={(dates) => {
                    setDateRange(dates as [Dayjs, Dayjs] | null)
                    if (dates && dates[0] && dates[1]) {
                      // 用户选择了完整的日期范围：设置 dateFrom 和 dateTo 并加载数据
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
                      // 用户清空了日期范围：清除 dateFrom 和 dateTo 筛选条件
                      setFilter({ dateFrom: undefined, dateTo: undefined, page: 1 })
                      loadRecords({ ...filter, dateFrom: undefined, dateTo: undefined, page: 1 })
                    }
                  }}
                  format="YYYY-MM-DD"
                  size="small"
                />
              </div>
              {/* 金额范围筛选 */}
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
                {/* 点击"确定"后才应用金额筛选（不像日期范围那样即时生效，因为金额需要用户确认） */}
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
              {/* 清除所有筛选：重置日期范围 UI、金额范围 UI、store 中的 filter、重新加载全部数据 */}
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

      {/* ========== 记录表格 ==========
          有数据时显示 Table，无数据时显示 Empty 空状态提示 */}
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
            rowKey="id" // 每行用记录 ID 作为唯一 key
            loading={loadingRecords} // 加载数据时表格显示骨架屏
            size="middle"
            pagination={{
              current: records?.page ?? 1,       // 当前页码
              pageSize: records?.pageSize ?? 20,  // 每页条数
              total: records?.total ?? 0,          // 总记录数
              showSizeChanger: true,               // 允许用户切换每页条数
              showQuickJumper: true,               // 允许用户输入页码快速跳转
              showTotal: (total) => `共 ${total} 条记录`, // 左下角显示总条数
              pageSizeOptions: ['10', '20', '50', '100'], // 每页条数选项
              onChange: handlePageChange
            }}
            scroll={{ x: 700 }} // 表格横向最小宽度 700px，列太多时可以横向滚动
          />
        )}
      </Card>

      {/* ========== 编辑记录模态框 ==========
          打开时自动回填当前记录的数据。
          分类级联选择器会根据 recordType（支出/收入）动态过滤选项：
          - 如果当前记录是收入，只显示收入类型的分类
          - 如果当前记录是支出，只显示支出类型的分类
          这样可以防止把收入记录改成支出分类（或反过来） */}
      <Modal
        title="编辑记录"
        open={editModalOpen}
        onOk={handleEditSubmit}
        onCancel={() => setEditModalOpen(false)}
        okText="保存"
        cancelText="取消"
        destroyOnClose // 关闭弹窗时销毁表单状态，下次打开是全新的
      >
        <Form form={editForm} layout="vertical" className="mt-4">
          {/* 类型切换：支出 / 收入 */}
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
              precision={2}   // 保留两位小数
              min={0.01}      // 最小金额 0.01 元
              prefix="¥"      // 输入框前缀显示 ¥
            />
          </Form.Item>
          <Form.Item
            name="categoryPath"
            label="分类"
            rules={[{ required: true, message: '请选择分类' }]}
          >
            {/* 根据当前选择的 type 动态过滤分类选项：
                - income 类型 → 只显示收入大类及其子分类
                - expense 类型 → 只显示支出大类及其子分类 */}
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
