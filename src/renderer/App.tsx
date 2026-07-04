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

// 从 localStorage 读取主题偏好
const getInitialTheme = (): boolean => {
  try {
    const stored = localStorage.getItem('watt-theme')
    return stored === 'dark'
  } catch {
    return false
  }
}

const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState('add')
  const [isDark, setIsDark] = useState(getInitialTheme)
  const { loadCategories, loadAvailableMonths } = useAppStore()

  const toggleTheme = () => {
    const next = !isDark
    setIsDark(next)
    try {
      localStorage.setItem('watt-theme', next ? 'dark' : 'light')
    } catch { /* ignore */ }
  }

  useEffect(() => {
    loadCategories()
    loadAvailableMonths()
  }, [])

  // 同步 body class
  useEffect(() => {
    document.body.className = isDark ? 'dark-mode' : 'light-mode'
  }, [isDark])

  const tabItems = [
    {
      key: 'add',
      label: (
        <span className="flex items-center gap-1.5">
          <PlusOutlined />
          记一笔
        </span>
      ),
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
