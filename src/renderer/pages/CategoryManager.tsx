/**
 * 分类管理页 —— 用户可自定义收支分类体系
 *
 * 【功能说明】
 * - 一级分类管理：添加、编辑（改名称/换图标）、删除
 * - 二级分类管理：在一级分类下添加、编辑、删除子分类
 * - 每个一级分类以卡片形式展示，卡片内列出其所有子分类（以 Tag 形式显示）
 *
 * 【重要提示】
 * - 删除一级分类会级联删除其所有子分类，相关账单记录会被归为"未分类"（category_id: 0）
 * - 删除二级分类后，相关记录仍保留但二级分类变为空
 * - 分类图标从 30 个 emoji 中选取，用户可以随意更换
 */
import React, { useEffect, useState } from 'react'
import {
  Card,
  Button,
  Modal,
  Input,
  Table,
  Space,
  Popconfirm,
  message,
  Tag,
  Collapse,
  Empty,
  Select,
  Tooltip
} from 'antd'
import {
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
  FolderOutlined,
  FileOutlined,
  ExclamationCircleOutlined,
  SettingOutlined
} from '@ant-design/icons'
import { useAppStore } from '../store/useAppStore'
import type { CategoryWithSubs, SubCategory } from '../types'

/**
 * 可选的分类图标列表（30 个常用 emoji）
 *
 * 用户在创建或编辑一级分类时，可以从这 30 个 emoji 中选择一个作为分类图标。
 * 图标选择器以网格形式展示，选中的图标会放大并带有蓝色边框高亮。
 */
const ICON_OPTIONS = [
  '🍽️', '🚗', '🏠', '🛒', '🎮', '💊', '📚', '👨‍👩‍👧‍👦', '💰', '📌',
  '☕', '🎂', '🍺', '🎁', '✈️', '🚇', '📱', '👗', '💄', '🏥',
  '🎓', '🐱', '🌿', '🎵', '📷', '🔧', '💼', '🏃', '🎬', '💻'
]

const CategoryManager: React.FC = () => {
  const { categories, loadCategories } = useAppStore()
  const [loading, setLoading] = useState(false) // 数据加载状态

  // ========== 一级分类编辑模态框状态 ==========
  // catModalOpen：控制一级分类编辑弹窗的显示/隐藏
  const [catModalOpen, setCatModalOpen] = useState(false)
  // editingCat：正在编辑的一级分类数据
  //   - 有 id → 编辑模式（更新已有分类）
  //   - 无 id → 新增模式（创建新分类）
  const [editingCat, setEditingCat] = useState<{ id?: number; name: string; icon: string }>({ name: '', icon: '📌' })

  // ========== 二级分类编辑模态框状态 ==========
  // subModalOpen：控制二级分类编辑弹窗的显示/隐藏
  const [subModalOpen, setSubModalOpen] = useState(false)
  // editingSub：正在编辑的二级分类数据
  const [editingSub, setEditingSub] = useState<{ id?: number; categoryId: number; name: string }>({ categoryId: 0, name: '' })
  // subCategoryId：当前操作的二级分类所属的一级分类 ID（用于新增场景）
  const [subCategoryId, setSubCategoryId] = useState<number>(0)

  // emoji 选择器的展开/收起状态（预留，当前未使用）
  const [showIconPicker, setShowIconPicker] = useState(false)

  // 页面初始化时加载分类数据
  useEffect(() => {
    loadCategories()
  }, [])

  /**
   * 强制刷新分类列表
   *
   * 为什么要用 useAppStore.setState({ categories: [] }) 先清空再加载？
   * 因为 loadCategories 内部有缓存守卫逻辑 —— 如果 categories 数组不为空，
   * 它可能跳过实际的加载操作。先清空数组可以绕过这个守卫，强制从后端重新获取最新数据。
   * 这在增删改分类后非常必要，确保 UI 显示的数据与后端完全一致。
   */
  const refreshCategories = async () => {
    setLoading(true)
    // 先清空 store 中的分类数据，绕过 loadCategories 的缓存守卫
    useAppStore.setState({ categories: [] })
    // 重新从后端加载分类数据
    await useAppStore.getState().loadCategories()
    setLoading(false)
  }

  /**
   * 打开新增一级分类的模态框
   * 初始化 editingCat 为空（无 id），表示创建模式
   */
  const openAddCat = () => {
    setEditingCat({ name: '', icon: '📌' }) // 默认图标为 📌
    setCatModalOpen(true)
  }

  /**
   * 打开编辑一级分类的模态框
   * 设置 editingCat 带有 id，表示编辑模式，表单会回填现有名称和图标
   *
   * @param cat - 要编辑的一级分类对象
   */
  const openEditCat = (cat: CategoryWithSubs) => {
    setEditingCat({ id: cat.id, name: cat.name, icon: cat.icon })
    setCatModalOpen(true)
  }

  /**
   * 保存一级分类（新增或更新）
   *
   * 分支逻辑：
   * - editingCat.id 存在 → 编辑模式，调用 updateCategory API 更新
   * - editingCat.id 不存在 → 新增模式，调用 addCategory API 创建
   *
   * 保存成功后关闭模态框并刷新分类列表。
   */
  const saveCat = async () => {
    if (!editingCat.name.trim()) {
      message.warning('请输入分类名称')
      return
    }
    try {
      if (editingCat.id) {
        // 编辑模式：更新已有分类
        await window.electronAPI.updateCategory(editingCat.id, editingCat.name.trim(), editingCat.icon)
        message.success('分类已更新')
      } else {
        // 新增模式：创建新分类
        await window.electronAPI.addCategory(editingCat.name.trim(), editingCat.icon)
        message.success('分类已添加')
      }
      setCatModalOpen(false)
      refreshCategories() // 刷新列表显示最新数据
    } catch (err) {
      message.error('操作失败')
    }
  }

  /**
   * 删除一级分类
   *
   * 级联删除的副作用：
   * - 该分类下的所有二级分类也会被删除
   * - 原本属于该分类的记账记录会被自动归为"未分类"（category_id: 0）
   * - 这是后端（Electron 主进程）处理的行为，前端只负责调用 API 并刷新
   *
   * @param id - 要删除的一级分类 ID
   */
  const deleteCat = async (id: number) => {
    try {
      await window.electronAPI.deleteCategory(id)
      message.success('分类已删除（相关记录已归为"未分类"）')
      refreshCategories()
    } catch (err) {
      message.error('删除失败')
    }
  }

  /**
   * 打开新增二级分类的模态框
   *
   * @param categoryId - 该二级分类所属的一级分类 ID
   */
  const openAddSub = (categoryId: number) => {
    setSubCategoryId(categoryId) // 记住父分类 ID，保存时需要用到
    setEditingSub({ categoryId, name: '' })
    setSubModalOpen(true)
  }

  /**
   * 打开编辑二级分类的模态框
   *
   * @param sub - 要编辑的二级分类对象
   */
  const openEditSub = (sub: SubCategory) => {
    setSubCategoryId(sub.category_id)
    setEditingSub({ id: sub.id, categoryId: sub.category_id, name: sub.name })
    setSubModalOpen(true)
  }

  /**
   * 保存二级分类（新增或更新）
   *
   * 分支逻辑与 saveCat 相同：
   * - editingSub.id 存在 → 更新
   * - editingSub.id 不存在 → 新增（需要 subCategoryId 标识父分类）
   */
  const saveSub = async () => {
    if (!editingSub.name.trim()) {
      message.warning('请输入分类名称')
      return
    }
    try {
      if (editingSub.id) {
        // 编辑模式：更新已有子分类
        await window.electronAPI.updateSubCategory(editingSub.id, editingSub.name.trim())
        message.success('子分类已更新')
      } else {
        // 新增模式：在指定一级分类下创建子分类
        await window.electronAPI.addSubCategory(subCategoryId, editingSub.name.trim())
        message.success('子分类已添加')
      }
      setSubModalOpen(false)
      refreshCategories()
    } catch (err) {
      message.error('操作失败')
    }
  }

  /**
   * 删除二级分类
   *
   * 删除二级分类的影响较小：相关记录仍然保留，只是二级分类字段变为空。
   * 这与删除一级分类不同（删除一级分类时记录会被归为"未分类"）。
   *
   * @param id - 要删除的二级分类 ID
   */
  const deleteSub = async (id: number) => {
    try {
      await window.electronAPI.deleteSubCategory(id)
      message.success('子分类已删除')
      refreshCategories()
    } catch (err) {
      message.error('删除失败')
    }
  }

  return (
    <div>
      {/* ========== 顶部操作栏 ==========
          左侧：重要提示文字（删除一级分类的副作用说明）
          右侧：添加一级分类按钮 */}
      <div className="flex justify-between items-center mb-4">
        <div className="text-gray-500 text-sm">
          <ExclamationCircleOutlined className="mr-1" />
          删除一级分类后，相关记录将归为"未分类"，子分类也会被删除
        </div>
        <Button type="primary" icon={<PlusOutlined />} onClick={openAddCat}>
          添加一级分类
        </Button>
      </div>

      {/* 无分类数据时显示空状态 */}
      {categories.length === 0 ? (
        <Empty description="暂无分类" />
      ) : (
        /* ========== 分类卡片列表 ==========
           每个一级分类显示为一张卡片，卡片内列出所有子分类 */
        <div className="space-y-3">
          {categories.map(cat => (
            <Card
              key={cat.id}
              bordered={false}
              size="small"
              // 卡片标题：图标 + 分类名 + 子分类数量标签
              title={
                <span className="text-base">
                  {cat.icon} {cat.name}
                  <Tag className="ml-2">{cat.sub_categories.length} 个子分类</Tag>
                </span>
              }
              // 卡片右上角操作按钮：加子分类 / 编辑 / 删除
              extra={
                <Space size="small">
                  <Button
                    size="small"
                    type="link"
                    icon={<PlusOutlined />}
                    onClick={() => openAddSub(cat.id)}
                  >
                    加子分类
                  </Button>
                  <Button
                    size="small"
                    type="link"
                    icon={<EditOutlined />}
                    onClick={() => openEditCat(cat)}
                  >
                    编辑
                  </Button>
                  {/* 删除一级分类需要二次确认，因为会级联删除所有子分类 */}
                  <Popconfirm
                    title={`确定要删除"${cat.name}"及其所有子分类吗？`}
                    description="相关记录将归为未分类"
                    onConfirm={() => deleteCat(cat.id)}
                    okText="确定删除"
                    cancelText="取消"
                    okButtonProps={{ danger: true }}
                  >
                    <Button size="small" type="link" danger icon={<DeleteOutlined />}>
                      删除
                    </Button>
                  </Popconfirm>
                </Space>
              }
            >
              {/* 子分类列表 */}
              {cat.sub_categories.length === 0 ? (
                <div className="text-gray-300 text-sm py-2">暂无子分类</div>
              ) : (
                /* 子分类以蓝色 Tag 形式展示，每个 Tag 上带有编辑和删除图标 */
                <div className="flex flex-wrap gap-2">
                  {cat.sub_categories.map(sub => (
                    <Tag
                      key={sub.id}
                      closable={false}
                      className="!py-1 !px-3 !text-sm cursor-pointer"
                      color="blue"
                    >
                      {sub.name}
                      {/* 点击编辑图标编辑子分类名称 */}
                      <EditOutlined
                        className="ml-1.5 text-xs opacity-50 hover:opacity-100"
                        onClick={() => openEditSub(sub)}
                      />
                      {/* 点击删除图标删除子分类（带二次确认） */}
                      <Popconfirm
                        title="删除此子分类？"
                        onConfirm={() => deleteSub(sub.id)}
                        okText="删除"
                        cancelText="取消"
                      >
                        <DeleteOutlined className="ml-1 text-xs opacity-50 hover:opacity-100 text-red-400" />
                      </Popconfirm>
                    </Tag>
                  ))}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      {/* ========== 一级分类编辑模态框 ==========
          包含两个编辑项：
          1. 图标选择器 —— 从 30 个 emoji 中点击选择，选中的图标会放大并显示蓝色边框
          2. 名称输入框 —— 最多 10 个字符
          标题根据 editingCat.id 是否存在显示"编辑一级分类"或"添加一级分类" */}
      <Modal
        title={editingCat.id ? '编辑一级分类' : '添加一级分类'}
        open={catModalOpen}
        onOk={saveCat}
        onCancel={() => setCatModalOpen(false)}
        okText="保存"
        cancelText="取消"
      >
        <div className="space-y-4 mt-4">
          {/* 图标选择区域 */}
          <div>
            <label className="block text-sm mb-2">图标</label>
            <div className="flex flex-wrap gap-2 mb-2">
              {ICON_OPTIONS.map(icon => (
                <span
                  key={icon}
                  className={`text-2xl cursor-pointer p-1 rounded transition-all ${
                    // 选中的图标：蓝色背景 + 放大 + 蓝色边框
                    editingCat.icon === icon ? 'bg-blue-100 scale-125 ring-2 ring-blue-400' : 'hover:bg-gray-100'
                  }`}
                  onClick={() => setEditingCat(prev => ({ ...prev, icon }))}
                >
                  {icon}
                </span>
              ))}
            </div>
          </div>
          {/* 名称输入区域 */}
          <div>
            <label className="block text-sm mb-2">名称</label>
            <Input
              value={editingCat.name}
              onChange={e => setEditingCat(prev => ({ ...prev, name: e.target.value }))}
              placeholder="例如：餐饮饮食"
              maxLength={10}
            />
          </div>
        </div>
      </Modal>

      {/* ========== 二级分类编辑模态框 ==========
          与一级分类编辑相比更简单，只有名称输入框（没有图标选择）。
          二级分类不需要图标，它继承一级分类的图标。
          标题根据 editingSub.id 是否存在显示"编辑子分类"或"添加子分类" */}
      <Modal
        title={editingSub.id ? '编辑子分类' : '添加子分类'}
        open={subModalOpen}
        onOk={saveSub}
        onCancel={() => setSubModalOpen(false)}
        okText="保存"
        cancelText="取消"
      >
        <div className="mt-4">
          <label className="block text-sm mb-2">名称</label>
          <Input
            value={editingSub.name}
            onChange={e => setEditingSub(prev => ({ ...prev, name: e.target.value }))}
            placeholder="例如：早餐"
            maxLength={10}
            autoFocus // 自动聚焦，方便用户直接输入
          />
        </div>
      </Modal>
    </div>
  )
}

export default CategoryManager
