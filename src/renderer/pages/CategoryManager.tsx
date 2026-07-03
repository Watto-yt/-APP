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

// 常用图标选项
const ICON_OPTIONS = [
  '🍽️', '🚗', '🏠', '🛒', '🎮', '💊', '📚', '👨‍👩‍👧‍👦', '💰', '📌',
  '☕', '🎂', '🍺', '🎁', '✈️', '🚇', '📱', '👗', '💄', '🏥',
  '🎓', '🐱', '🌿', '🎵', '📷', '🔧', '💼', '🏃', '🎬', '💻'
]

const CategoryManager: React.FC = () => {
  const { categories, loadCategories } = useAppStore()
  const [loading, setLoading] = useState(false)

  // 一级分类编辑模态框
  const [catModalOpen, setCatModalOpen] = useState(false)
  const [editingCat, setEditingCat] = useState<{ id?: number; name: string; icon: string }>({ name: '', icon: '📌' })

  // 二级分类编辑模态框
  const [subModalOpen, setSubModalOpen] = useState(false)
  const [editingSub, setEditingSub] = useState<{ id?: number; categoryId: number; name: string }>({ categoryId: 0, name: '' })
  const [subCategoryId, setSubCategoryId] = useState<number>(0)

  // emoji 选择器
  const [showIconPicker, setShowIconPicker] = useState(false)

  useEffect(() => {
    loadCategories()
  }, [])

  const refreshCategories = async () => {
    setLoading(true)
    // 强制重新加载
    useAppStore.setState({ categories: [] })
    await useAppStore.getState().loadCategories()
    setLoading(false)
  }

  // 打开新增一级分类
  const openAddCat = () => {
    setEditingCat({ name: '', icon: '📌' })
    setCatModalOpen(true)
  }

  // 打开编辑一级分类
  const openEditCat = (cat: CategoryWithSubs) => {
    setEditingCat({ id: cat.id, name: cat.name, icon: cat.icon })
    setCatModalOpen(true)
  }

  // 保存一级分类
  const saveCat = async () => {
    if (!editingCat.name.trim()) {
      message.warning('请输入分类名称')
      return
    }
    try {
      if (editingCat.id) {
        await window.electronAPI.updateCategory(editingCat.id, editingCat.name.trim(), editingCat.icon)
        message.success('分类已更新')
      } else {
        await window.electronAPI.addCategory(editingCat.name.trim(), editingCat.icon)
        message.success('分类已添加')
      }
      setCatModalOpen(false)
      refreshCategories()
    } catch (err) {
      message.error('操作失败')
    }
  }

  // 删除一级分类
  const deleteCat = async (id: number) => {
    try {
      await window.electronAPI.deleteCategory(id)
      message.success('分类已删除（相关记录已归为"未分类"）')
      refreshCategories()
    } catch (err) {
      message.error('删除失败')
    }
  }

  // 打开新增二级分类
  const openAddSub = (categoryId: number) => {
    setSubCategoryId(categoryId)
    setEditingSub({ categoryId, name: '' })
    setSubModalOpen(true)
  }

  // 打开编辑二级分类
  const openEditSub = (sub: SubCategory) => {
    setSubCategoryId(sub.category_id)
    setEditingSub({ id: sub.id, categoryId: sub.category_id, name: sub.name })
    setSubModalOpen(true)
  }

  // 保存二级分类
  const saveSub = async () => {
    if (!editingSub.name.trim()) {
      message.warning('请输入分类名称')
      return
    }
    try {
      if (editingSub.id) {
        await window.electronAPI.updateSubCategory(editingSub.id, editingSub.name.trim())
        message.success('子分类已更新')
      } else {
        await window.electronAPI.addSubCategory(subCategoryId, editingSub.name.trim())
        message.success('子分类已添加')
      }
      setSubModalOpen(false)
      refreshCategories()
    } catch (err) {
      message.error('操作失败')
    }
  }

  // 删除二级分类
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
      <div className="flex justify-between items-center mb-4">
        <div className="text-gray-500 text-sm">
          <ExclamationCircleOutlined className="mr-1" />
          删除一级分类后，相关记录将归为"未分类"，子分类也会被删除
        </div>
        <Button type="primary" icon={<PlusOutlined />} onClick={openAddCat}>
          添加一级分类
        </Button>
      </div>

      {categories.length === 0 ? (
        <Empty description="暂无分类" />
      ) : (
        <div className="space-y-3">
          {categories.map(cat => (
            <Card
              key={cat.id}
              bordered={false}
              size="small"
              title={
                <span className="text-base">
                  {cat.icon} {cat.name}
                  <Tag className="ml-2">{cat.sub_categories.length} 个子分类</Tag>
                </span>
              }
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
              {cat.sub_categories.length === 0 ? (
                <div className="text-gray-300 text-sm py-2">暂无子分类</div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {cat.sub_categories.map(sub => (
                    <Tag
                      key={sub.id}
                      closable={false}
                      className="!py-1 !px-3 !text-sm cursor-pointer"
                      color="blue"
                    >
                      {sub.name}
                      <EditOutlined
                        className="ml-1.5 text-xs opacity-50 hover:opacity-100"
                        onClick={() => openEditSub(sub)}
                      />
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

      {/* 一级分类编辑模态框 */}
      <Modal
        title={editingCat.id ? '编辑一级分类' : '添加一级分类'}
        open={catModalOpen}
        onOk={saveCat}
        onCancel={() => setCatModalOpen(false)}
        okText="保存"
        cancelText="取消"
      >
        <div className="space-y-4 mt-4">
          <div>
            <label className="block text-sm mb-2">图标</label>
            <div className="flex flex-wrap gap-2 mb-2">
              {ICON_OPTIONS.map(icon => (
                <span
                  key={icon}
                  className={`text-2xl cursor-pointer p-1 rounded transition-all ${
                    editingCat.icon === icon ? 'bg-blue-100 scale-125 ring-2 ring-blue-400' : 'hover:bg-gray-100'
                  }`}
                  onClick={() => setEditingCat(prev => ({ ...prev, icon }))}
                >
                  {icon}
                </span>
              ))}
            </div>
          </div>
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

      {/* 二级分类编辑模态框 */}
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
            autoFocus
          />
        </div>
      </Modal>
    </div>
  )
}

export default CategoryManager
