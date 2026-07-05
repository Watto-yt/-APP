/**
 * App - 应用根组件
 *
 * 这是整个瓦特记账 APP 的最顶层组件，负责：
 * 1. 整体布局框架（Ant Design Layout：顶部标题栏 + 中部内容区）
 * 2. Tab 标签页导航（记一笔 / 账单记录 / 统计分析 / 分类管理 / 贪吃蛇）
 * 3. 深色/浅色主题切换（切换开关在右上角）
 * 4. 全局 Ant Design 主题配置（品牌色、圆角、中文语言包）
 * 5. 应用初始化（预加载分类列表和可用月份，供多个子页面共用）
 *
 * 组件树结构：
 *   ConfigProvider（全局主题）→ Layout（页面布局）
 *     → Header（顶部导航栏：Logo + 主题切换开关）
 *     → Content（主体区域：Tabs 标签页容器）
 *       → Tab 1: AddRecord（记一笔）
 *       → Tab 2: RecordList（账单记录）
 *       → Tab 3: Statistics（统计分析）
 *       → Tab 4: CategoryManager（分类管理）
 *       → Tab 5: SnakeGame（贪吃蛇）
 */
import React, { useEffect, useState } from 'react'
import {
  Layout,
  Tabs,
  ConfigProvider,
  theme,
  Typography,
  Switch,
  Space
} from 'antd'
import {
  PlusOutlined,
  UnorderedListOutlined,
  PieChartOutlined,
  SettingOutlined,
  BulbOutlined
} from '@ant-design/icons'
import zhCN from 'antd/locale/zh_CN'
import AddRecord from './pages/AddRecord'
import RecordList from './pages/RecordList'
import Statistics from './pages/Statistics'
import CategoryManager from './pages/CategoryManager'
import SnakeGame from './pages/SnakeGame'
import { useAppStore } from './store/useAppStore'

const { Header, Content } = Layout
const { Title } = Typography

/**
 * 从浏览器的 localStorage 读取用户上次选择的主题偏好
 *
 * 存储键：'watt-theme'
 * 存储值：'dark'（深色模式）或 'light'（浅色模式，默认）
 * 如果没有存储过（首次打开 APP），则默认使用浅色模式
 *
 * 为什么用 localStorage 而不是后端：
 * - 主题偏好是纯 UI 设置，不需要持久化到后端
 * - localStorage 读取是同步的，页面首次渲染时就能获取到，不会闪白屏
 * - 即使清除数据文件，主题偏好也不受影响
 */
const getInitialTheme = (): boolean => {
  try {
    const stored = localStorage.getItem('watt-theme')
    return stored === 'dark'
  } catch {
    return false // 隐私模式或 localStorage 被禁用时兜底
  }
}

const App: React.FC = () => {
  // 当前激活的 Tab 标签页 key，默认停在"记一笔"
  const [activeTab, setActiveTab] = useState('add')
  // 是否深色模式，初始值从 localStorage 读取
  const [isDark, setIsDark] = useState(getInitialTheme)
  // 从全局 store 获取预加载函数
  const { loadCategories, loadAvailableMonths } = useAppStore()

  /**
   * 切换深色/浅色主题
   *
   * 执行两个操作：
   * 1. 更新 React 状态（触发组件重新渲染，切换 Ant Design 主题）
   * 2. 写入 localStorage（下次打开 APP 时保持用户选择）
   *
   * 注意：不直接操作 CSS，而是通过 ConfigProvider 的 theme.algorithm
   * 让 Ant Design 5 自动计算所有组件的颜色
   */
  const toggleTheme = () => {
    const next = !isDark
    setIsDark(next)
    try {
      localStorage.setItem('watt-theme', next ? 'dark' : 'light')
    } catch { /* ignore */ }
  }

  // ── 应用启动时预加载共享数据 ──
  //
  // 为什么在 APP 根组件初始化，而不是在各个子页面各自加载？
  // - categories（分类列表）：被"记一笔"、"账单记录"、"分类管理"三个页面共用
  // - availableMonths（可用月份）：被"账单记录"、"统计分析"共用
  // - 提前加载到 Zustand store 中，各页面直接读取，避免重复的网络请求
  // - 空依赖数组 [] 表示仅在组件挂载时执行一次
  useEffect(() => {
    loadCategories()
    loadAvailableMonths()
  }, [])

  /**
   * 将主题状态同步到 body 元素的 CSS class
   *
   * 为什么需要设置 body 的 class？
   * - Ant Design 的暗色算法（theme.darkAlgorithm）会自动处理 Ant Design 组件
   * - 但有些自定义样式和第三方组件（如贪吃蛇 Canvas）需要通过 CSS class 来判断主题
   * - .dark-mode / .light-mode 作为全局 CSS 选择器，方便各组件自行适配
   */
  useEffect(() => {
    document.body.className = isDark ? 'dark-mode' : 'light-mode'
  }, [isDark])

  /**
   * Tab 标签页配置
   *
   * 每个 Tab 包含三个属性：
   * - key：唯一标识，用于 activeKey 匹配和 onChange 回调
   * - label：标签页标题（图标 + 文字）
   * - children：标签页内的内容组件
   *
   * 第 1 个 Tab（记一笔）特殊处理：传入 onSuccess 回调
   * 当用户成功提交一条记录后，自动跳转到"账单记录"Tab，
   * 让用户能立即看到刚才记的内容
   */
  const tabItems = [
    {
      key: 'add',
      label: (
        <span className="flex items-center gap-1.5">
          <PlusOutlined />
          记一笔
        </span>
      ),
      /**
       * onSuccess 回调：
       * 记账成功后自动跳转到"账单记录" Tab
       * 用户刚记完一笔账，最自然的下一步就是看看记录列表
       * 这个跳转省去了用户手动切换 Tab 的操作
       */
      children: <AddRecord onSuccess={() => setActiveTab('records')} />
    },
    {
      key: 'records',
      label: (
        <span className="flex items-center gap-1.5">
          <UnorderedListOutlined />
          账单记录
        </span>
      ),
      children: <RecordList />
    },
    {
      key: 'stats',
      label: (
        <span className="flex items-center gap-1.5">
          <PieChartOutlined />
          统计分析
        </span>
      ),
      children: <Statistics />
    },
    {
      key: 'settings',
      label: (
        <span className="flex items-center gap-1.5">
          <SettingOutlined />
          分类管理
        </span>
      ),
      children: <CategoryManager />
    },
    {
      key: 'snake',
      label: (
        <span className="flex items-center gap-1.5">
          🐍 贪吃蛇
        </span>
      ),
      children: <SnakeGame />
    }
  ]

  return (
    {/* ── ConfigProvider：Ant Design 全局配置容器 ──
        所有 Ant Design 组件（Button、Card、Table 等）都会继承这里的设置
        - locale={zhCN}：使用中文语言包（日期选择器、表格、确认框等都显示中文）
        - theme.algorithm：Ant Design 5 的主题算法
          * theme.darkAlgorithm：深色模式 —— Ant Design 自动将所有组件的背景、文字、
            边框颜色替换为深色系配色，无需手动写 CSS
          * theme.defaultAlgorithm：浅色模式 —— 默认的亮色配色
        - token.colorPrimary：品牌主色调，设为 Ant Design 标准蓝 (#1677ff)
          所有使用 primary color 的组件（按钮、链接、选中态等）都会统一为这个蓝色
        - token.borderRadius：全局圆角大小，8px 给界面一个柔和的视觉感受 */}
    <ConfigProvider
      locale={zhCN}
      theme={{
        algorithm: isDark ? theme.darkAlgorithm : theme.defaultAlgorithm,
        token: {
          colorPrimary: '#1677ff',
          borderRadius: 8
        }
      }}
    >
      <Layout className="min-h-screen">
        <Header
          className="flex items-center px-6"
          style={{
            background: 'linear-gradient(135deg, #1677ff 0%, #0958d9 100%)',
            height: 56
          }}
        >
          <Title
            level={4}
            className="!mb-0 flex-1"
            style={{ color: '#fff', letterSpacing: 2 }}
          >
            ⚡ 瓦特记账
          </Title>
          <Space>
            <BulbOutlined style={{ color: '#fff', fontSize: 16 }} />
            <Switch
              checked={isDark}
              onChange={toggleTheme}
              checkedChildren="🌙"
              unCheckedChildren="☀️"
              size="small"
            />
          </Space>
        </Header>

        <Content className="px-4 py-4 md:px-8 md:py-6 max-w-5xl mx-auto w-full">
          <div className="rounded-xl p-4 min-h-[600px]"
            style={{ background: 'var(--card-bg, #fff)' }}>
            <Tabs
              activeKey={activeTab}
              onChange={setActiveTab}
              items={tabItems}
              size="large"
              className="[&_.ant-tabs-nav]:!mb-6"
            />
          </div>
        </Content>
      </Layout>
    </ConfigProvider>
  )
}

export default App
