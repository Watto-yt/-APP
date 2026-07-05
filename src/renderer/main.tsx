/**
 * main.tsx - 瓦特记账 APP 的渲染进程入口文件
 *
 * 这是整个前端应用的起点，React 从这里启动并挂载到页面。
 *
 * Electron 应用的架构是"一个主进程 + 多个渲染进程"，
 * 这个文件运行在渲染进程中，相当于浏览器环境中的网页入口。
 * 主进程在 background/main.ts 中，负责窗口管理和系统级操作。
 *
 * 启动流程：
 *   1. Electron 主进程创建一个 BrowserWindow（浏览器窗口）
 *   2. BrowserWindow 加载 index.html
 *   3. index.html 中有一个 <div id="root"></div>
 *   4. 这个 main.tsx 执行，React 将 <App /> 组件渲染到 #root 元素中
 *   5. 整个 APP 界面由此呈现
 *
 * 渲染进程 vs 主进程的区别：
 *   渲染进程（这里）—— 负责 UI 界面，可以操作 DOM，
 *     但不能直接访问文件系统、系统对话框等 Node.js API
 *   主进程（background/main.ts）—— 负责文件读写、窗口控制等系统级操作，
 *     通过 IPC（进程间通信）与渲染进程交互
 */
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
// global.css 包含：
// 1. Tailwind CSS 的三个指令（@tailwind base/components/utilities）
// 2. 全局基础样式（body 边距、字体、滚动条美化、暗色模式 CSS 变量等）
import './styles/global.css'

/**
 * 使用 React 18 的 createRoot API 渲染应用
 *
 * React.StrictMode 的作用：
 * - 仅在开发模式下启用，生产构建时自动失效
 * - 会故意让组件渲染两次，帮助发现副作用相关的 bug
 * - 会在控制台输出额外的警告信息（如过时的 API 使用）
 * - 对用户来说完全无感知，不影响最终应用的运行
 *
 * document.getElementById('root')! 末尾的感叹号：
 *   TypeScript 非空断言，告诉编译器"我确定 #root 元素存在，不是 null"
 *   如果 index.html 中缺少 <div id="root">，这行会在运行时崩溃
 */
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
