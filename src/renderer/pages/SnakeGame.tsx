/**
 * SnakeGame - 贪吃蛇小游戏
 *
 * 在 HTML Canvas 上运行经典贪吃蛇游戏，作为记账 APP 的休闲小功能。
 *
 * 核心特性：
 * - Canvas 绘制（自绘蛇身、食物、网格背景、各种状态遮罩）
 * - requestAnimationFrame 游戏循环（每秒 60 帧但按固定间隔移动蛇）
 * - 键盘控制（方向键 / WASD 移动，空格暂停，Enter 重新开始）
 * - 适配暗色模式（通过 body CSS class 判断当前主题）
 * - 适配高分屏（HiDPI，根据 window.devicePixelRatio 放大绘制缓冲区防止模糊）
 * - 速度递增机制（每吃一个食物，移动间隔缩短，游戏越来越快）
 * - 最高分记录（存储在 localStorage，跨会话保持）
 *
 * 游戏状态机：idle → running → (paused ⇄ running) → over → idle
 */
import React, { useRef, useEffect, useState, useCallback } from 'react'
import { Button, Space, Card, Statistic } from 'antd'
import {
  PlayCircleOutlined,
  PauseCircleOutlined,
  ReloadOutlined,
  TrophyOutlined,
  CaretUpOutlined,
  CaretDownOutlined,
  CaretLeftOutlined,
  CaretRightOutlined
} from '@ant-design/icons'

// ── 类型定义 ────────────────────────────────────────────

interface Point {
  x: number
  y: number
}

type Direction = 'up' | 'down' | 'left' | 'right'

interface GameState {
  snake: Point[]
  food: Point
  direction: Direction
  score: number
}

// ── 常量 ────────────────────────────────────────────────

// 棋盘尺寸：20×20 的网格
const GRID_SIZE = 20
// 每个格子的像素大小（CSS 像素，未考虑 HiDPI）
const CELL_SIZE = 20 // canvas = 400 × 400
// Canvas 的总尺寸（CSS 像素）
const CANVAS_SIZE = GRID_SIZE * CELL_SIZE

// 蛇的初始位置：水平 3 格，从 (10,10) 到 (8,10)，初始方向为右
const INITIAL_SNAKE: Point[] = [
  { x: 10, y: 10 },
  { x: 9, y: 10 },
  { x: 8, y: 10 },
]

/**
 * 速度常量说明：
 *
 * INITIAL_MOVE_MS = 140ms
 *   游戏开始时蛇每 140 毫秒移动一格，约每秒 7 步
 *   这个速度对新手友好，有足够的反应时间来转向
 *
 * MIN_MOVE_MS = 55ms
 *   蛇的最快速度，约每秒 18 步
 *   即使老手也有挑战性，不会快到不可玩
 *
 * SPEED_STEP = 3ms
 *   每吃到一个食物，移动间隔缩短 3 毫秒
 *   速度变化平缓，玩家不会感到突兀
 *   从 140ms 降到 55ms 需要吃约 28 个食物，游戏节奏渐进加速
 */
const INITIAL_MOVE_MS = 140  // 初始每次移动间隔（ms）
const MIN_MOVE_MS = 55       // 最快速度
const SPEED_STEP = 3         // 每吃一个食物加快的毫秒数

// ── 工具函数 ────────────────────────────────────────────

const isDark = () => document.body.classList.contains('dark-mode')

/** 在未被蛇占用的格子中随机生成食物 */
const spawnFood = (snake: Point[]): Point => {
  const occupied = new Set(snake.map(p => `${p.x},${p.y}`))
  const free: Point[] = []
  for (let x = 0; x < GRID_SIZE; x++) {
    for (let y = 0; y < GRID_SIZE; y++) {
      if (!occupied.has(`${x},${y}`)) free.push({ x, y })
    }
  }
  if (free.length === 0) return { x: -1, y: -1 } // 胜利（极其罕见）
  return free[Math.floor(Math.random() * free.length)]
}

/** 方向是否互为反向 */
const isOpposite = (a: Direction, b: Direction): boolean =>
  (a === 'up' && b === 'down') ||
  (a === 'down' && b === 'up') ||
  (a === 'left' && b === 'right') ||
  (a === 'right' && b === 'left')

// ── 组件 ────────────────────────────────────────────────

const SnakeGame: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const animRef = useRef<number>(0)
  const lastMoveRef = useRef<number>(0)
  const dprRef = useRef(window.devicePixelRatio || 1)

  // 可变游戏状态存 ref，避免闭包陈旧问题
  const gs = useRef<GameState>({
    snake: INITIAL_SNAKE.map(p => ({ ...p })),
    food: spawnFood(INITIAL_SNAKE),
    direction: 'right',
    score: 0,
  })

  const moveIntervalRef = useRef(INITIAL_MOVE_MS)
  const directionQueue = useRef<Direction[]>([]) // 缓冲按键，防止一帧内多次转向

  // UI 状态
  const [status, setStatus] = useState<'idle' | 'running' | 'paused' | 'over'>('idle')
  const statusRef = useRef(status)

  // 同步 status 到 ref（在 effect 而非 render 阶段，避免并发模式反模式）
  useEffect(() => {
    statusRef.current = status
  }, [status])

  /**
   * 【useEffect 1】HiDPI 画布初始化 —— 解决高分屏模糊问题
   *
   * 为什么需要这个 useEffect？
   *   Canvas 元素有两个尺寸概念：
   *   - CSS 尺寸（style.width/height）：在页面上占据的视觉大小
   *   - 缓冲区尺寸（canvas.width/height）：实际像素缓冲区的大小
   *   在 Retina 屏幕（devicePixelRatio=2）上，如果缓冲区尺寸 = CSS 尺寸，
   *   每个 CSS 像素只有 1 个物理像素，看起来是模糊的。
   *   解决：把缓冲区放大 devicePixelRatio 倍，
   *   然后绘制时用 ctx.setTransform(dpr...) 把坐标缩回去，
   *   这样 1 个 CSS 像素对应 dpr 个物理像素，清晰锐利。
   *
   * 为什么在空依赖的 useEffect 中执行？
   *   Canvas 的初始尺寸设置只需做一次，与状态无关。
   *   组件卸载重挂时重新执行。
   */
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const dpr = window.devicePixelRatio || 1
    dprRef.current = dpr
    canvas.width = CANVAS_SIZE * dpr
    canvas.height = CANVAS_SIZE * dpr
  }, [])

  const [score, setScore] = useState(0)
  const [highScore, setHighScore] = useState(() => {
    try {
      return parseInt(localStorage.getItem('snake-high-score') || '0', 10)
    } catch {
      return 0
    }
  })

  // ── 核心游戏逻辑 ────────────────────────────────────

  /** 移动蛇一步，返回是否存活 */
  const step = useCallback((): boolean => {
    const state = gs.current

    // 消费方向队列
    while (directionQueue.current.length > 0) {
      const next = directionQueue.current.shift()!
      if (!isOpposite(next, state.direction)) {
        state.direction = next
        break
      }
    }

    const head = state.snake[0]
    const dir = state.direction
    const newHead: Point = { x: head.x, y: head.y }

    switch (dir) {
      case 'up':    newHead.y -= 1; break
      case 'down':  newHead.y += 1; break
      case 'left':  newHead.x -= 1; break
      case 'right': newHead.x += 1; break
    }

    // 碰墙检测
    if (newHead.x < 0 || newHead.x >= GRID_SIZE || newHead.y < 0 || newHead.y >= GRID_SIZE) {
      return false
    }

    // 碰自己检测（排除尾部，因为尾部即将移走）
    for (let i = 0; i < state.snake.length - 1; i++) {
      if (state.snake[i].x === newHead.x && state.snake[i].y === newHead.y) {
        return false
      }
    }

    // 吃到食物
    const ate = newHead.x === state.food.x && newHead.y === state.food.y

    state.snake = [newHead, ...state.snake]
    if (ate) {
      state.score += 1
      state.food = spawnFood(state.snake)
      // 加速
      moveIntervalRef.current = Math.max(MIN_MOVE_MS, moveIntervalRef.current - SPEED_STEP)
    } else {
      state.snake.pop() // 移除尾部
    }

    if (state.food.x === -1) {
      // 胜利：蛇填满整个棋盘
      return false
    }

    return true
  }, [])

  // ── 绘制 ─────────────────────────────────────────────

  const draw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    // 应用 HiDPI 缩放，使所有绘制坐标以 CSS 像素为单位
    const dpr = dprRef.current
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    const dark = isDark()
    const state = gs.current

    // 背景
    ctx.fillStyle = dark ? '#1a1a2e' : '#f0f5e8'
    ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)

    // 网格线
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)'
    ctx.lineWidth = 0.5
    for (let i = 0; i <= GRID_SIZE; i++) {
      const pos = i * CELL_SIZE
      ctx.beginPath()
      ctx.moveTo(pos, 0)
      ctx.lineTo(pos, CANVAS_SIZE)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(0, pos)
      ctx.lineTo(CANVAS_SIZE, pos)
      ctx.stroke()
    }

    // 食物
    const fx = state.food.x * CELL_SIZE + CELL_SIZE / 2
    const fy = state.food.y * CELL_SIZE + CELL_SIZE / 2

    // 食物光晕
    const glowGrad = ctx.createRadialGradient(fx, fy, 2, fx, fy, 14)
    glowGrad.addColorStop(0, dark ? 'rgba(255,107,107,0.6)' : 'rgba(255,77,77,0.5)')
    glowGrad.addColorStop(1, 'rgba(255,107,107,0)')
    ctx.fillStyle = glowGrad
    ctx.beginPath()
    ctx.arc(fx, fy, 14, 0, Math.PI * 2)
    ctx.fill()

    // 食物主体
    ctx.fillStyle = dark ? '#ff6b6b' : '#e63946'
    ctx.beginPath()
    ctx.arc(fx, fy, CELL_SIZE / 2 - 1.5, 0, Math.PI * 2)
    ctx.fill()

    // 食物高光
    ctx.fillStyle = 'rgba(255,255,255,0.3)'
    ctx.beginPath()
    ctx.arc(fx - 2, fy - 2, 3, 0, Math.PI * 2)
    ctx.fill()

    // 蛇身
    state.snake.forEach((seg, i) => {
      const sx = seg.x * CELL_SIZE
      const sy = seg.y * CELL_SIZE
      const pad = 1.2
      const r = 5

      if (i === 0) {
        // 蛇头
        ctx.fillStyle = dark ? '#4ade80' : '#2d8a4e'
        roundRect(ctx, sx + pad, sy + pad, CELL_SIZE - pad * 2, CELL_SIZE - pad * 2, r)
        ctx.fill()

        // 蛇头高光
        ctx.fillStyle = 'rgba(255,255,255,0.25)'
        ctx.beginPath()
        ctx.arc(sx + CELL_SIZE / 2 - 1, sy + CELL_SIZE / 2 - 1, 3.5, 0, Math.PI * 2)
        ctx.fill()

        // 眼睛
        const eyeR = 2.8
        ctx.fillStyle = '#fff'
        const dir = state.direction
        let ex1: number, ey1: number, ex2: number, ey2: number
        const cx = sx + CELL_SIZE / 2
        const cy = sy + CELL_SIZE / 2

        switch (dir) {
          case 'right': ex1 = cx + 2; ey1 = cy - 3; ex2 = cx + 2; ey2 = cy + 3; break
          case 'left':  ex1 = cx - 2; ey1 = cy - 3; ex2 = cx - 2; ey2 = cy + 3; break
          case 'up':    ex1 = cx - 3; ey1 = cy - 2; ex2 = cx + 3; ey2 = cy - 2; break
          case 'down':  ex1 = cx - 3; ey1 = cy + 2; ex2 = cx + 3; ey2 = cy + 2; break
        }
        ctx.beginPath(); ctx.arc(ex1, ey1, eyeR, 0, Math.PI * 2); ctx.fill()
        ctx.beginPath(); ctx.arc(ex2, ey2, eyeR, 0, Math.PI * 2); ctx.fill()
        ctx.fillStyle = '#111'
        ctx.beginPath(); ctx.arc(ex1, ey1, 1.4, 0, Math.PI * 2); ctx.fill()
        ctx.beginPath(); ctx.arc(ex2, ey2, 1.4, 0, Math.PI * 2); ctx.fill()
      } else {
        // 蛇身
        const alpha = 1 - (i / (state.snake.length + 8)) * 0.5
        ctx.fillStyle = dark
          ? `rgba(74, 222, 128, ${alpha})`
          : `rgba(45, 138, 78, ${alpha})`
        roundRect(ctx, sx + pad, sy + pad, CELL_SIZE - pad * 2, CELL_SIZE - pad * 2, r)
        ctx.fill()
      }
    })

    // 暂停遮罩
    if (statusRef.current === 'paused') {
      ctx.fillStyle = 'rgba(0,0,0,0.45)'
      ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)
      ctx.fillStyle = '#fff'
      ctx.font = 'bold 28px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('已暂停', CANVAS_SIZE / 2, CANVAS_SIZE / 2 - 4)
      ctx.font = '14px sans-serif'
      ctx.fillText('按 空格键 继续', CANVAS_SIZE / 2, CANVAS_SIZE / 2 + 28)
    }

    // 待开始遮罩
    if (statusRef.current === 'idle') {
      ctx.fillStyle = 'rgba(0,0,0,0.35)'
      ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)
      ctx.fillStyle = '#fff'
      ctx.font = 'bold 24px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('🐍 贪吃蛇', CANVAS_SIZE / 2, CANVAS_SIZE / 2 - 8)
      ctx.font = '14px sans-serif'
      ctx.fillText('按 空格键 或点击"开始"', CANVAS_SIZE / 2, CANVAS_SIZE / 2 + 24)
    }

    // 结束遮罩
    if (statusRef.current === 'over') {
      ctx.fillStyle = 'rgba(0,0,0,0.55)'
      ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)
      ctx.fillStyle = '#fff'
      ctx.font = 'bold 28px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('游戏结束', CANVAS_SIZE / 2, CANVAS_SIZE / 2 - 12)
      ctx.font = '18px sans-serif'
      ctx.fillText(`得分：${gs.current.score}`, CANVAS_SIZE / 2, CANVAS_SIZE / 2 + 22)
      ctx.font = '13px sans-serif'
      ctx.fillText('按 Enter 重新开始', CANVAS_SIZE / 2, CANVAS_SIZE / 2 + 48)
    }
  }, [])

  // ── 游戏循环 ──────────────────────────────────────────

  /**
   * 游戏主循环 —— requestAnimationFrame (rAF) 回调
   *
   * 工作原理（类比节拍器 🎵）：
   *   浏览器每秒钟调用 gameLoop 约 60 次（一帧 = 约 16.7ms）
   *   但蛇不应该每帧都移动，否则会快到不可控
   *   所以我们用"时间门控"来限速：
   *     - 每帧进来，先看距离上次移动过去了多少毫秒
   *     - 如果 ≥ moveIntervalRef.current（当前速度间隔），就执行一步
   *     - 否则跳过，等下一帧再说
   *   好比节拍器：嘀-嗒-嘀-嗒，一帧一帧地打拍子，
   *   但蛇只在"嘀"的时候走一步，其他拍子只是重绘画面
   *
   * 为什么用 requestAnimationFrame 而不是 setInterval？
   *   1. rAF 与显示器刷新率同步（60Hz），画面更流畅
   *   2. 浏览器标签页切到后台时自动暂停 rAF，节省 CPU
   *   3. rAF 的时间戳参数（timestamp）来自浏览器的高精度计时器，比 Date.now() 更准
   *
   * @param timestamp - 浏览器提供的 DOMHighResTimeStamp，页面加载后的毫秒数
   */
  const gameLoop = useCallback((timestamp: number) => {
    const currentStatus = statusRef.current

    if (currentStatus === 'running') {
      if (timestamp - lastMoveRef.current >= moveIntervalRef.current) {
        const alive = step()
        if (!alive) {
          // 游戏结束
          gs.current.snake = [gs.current.snake[0], ...gs.current.snake] // 展示碰撞瞬间
          const finalScore = gs.current.score
          setScore(finalScore)
          setStatus('over')
          statusRef.current = 'over'

          // 更新最高分
          try {
            const prev = parseInt(localStorage.getItem('snake-high-score') || '0', 10)
            if (finalScore > prev) {
              localStorage.setItem('snake-high-score', String(finalScore))
              setHighScore(finalScore)
            }
          } catch { /* ignore */ }

          draw()
          return // 本帧停止，等待 startGame 或 unpause 重启 rAF
        }
        setScore(gs.current.score)
        lastMoveRef.current = timestamp
      }
    }

    // idle/over：不需要连续渲染，仅在状态变化时由 useEffect 触发单次绘制
    if (currentStatus === 'idle' || currentStatus === 'over') {
      return
    }

    draw()
    animRef.current = requestAnimationFrame(gameLoop)
  }, [step, draw])

  // ── 控制函数 ──────────────────────────────────────────

  const startGame = useCallback(() => {
    gs.current = {
      snake: INITIAL_SNAKE.map(p => ({ ...p })),
      food: spawnFood(INITIAL_SNAKE),
      direction: 'right',
      score: 0,
    }
    moveIntervalRef.current = INITIAL_MOVE_MS
    directionQueue.current = []
    lastMoveRef.current = 0
    setScore(0)
    setStatus('running')
    statusRef.current = 'running'
  }, [])

  const togglePause = useCallback(() => {
    if (statusRef.current === 'running') {
      setStatus('paused')
      statusRef.current = 'paused'
    } else if (statusRef.current === 'paused') {
      lastMoveRef.current = 0 // 防止 unpause 瞬间蛇移动
      setStatus('running')
      statusRef.current = 'running'
    }
  }, [])

  const restart = useCallback(() => {
    startGame()
  }, [startGame])

  // ── 键盘事件 ──────────────────────────────────────────

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // 用户正在输入框中打字时，不拦截按键
      const activeEl = document.activeElement
      if (
        activeEl &&
        (activeEl instanceof HTMLInputElement ||
          activeEl instanceof HTMLTextAreaElement ||
          activeEl instanceof HTMLSelectElement ||
          (activeEl as HTMLElement).isContentEditable)
      ) {
        return
      }

      const currentStatus = statusRef.current

      // 方向键（运行中）
      if (currentStatus === 'running') {
        const dirMap: Record<string, Direction> = {
          ArrowUp: 'up',    w: 'up',    W: 'up',
          ArrowDown: 'down', s: 'down',  S: 'down',
          ArrowLeft: 'left', a: 'left',  A: 'left',
          ArrowRight: 'right', d: 'right', D: 'right',
        }
        const dir = dirMap[e.key]
        if (dir) {
          e.preventDefault()
          // 限制队列长度防止疯狂按键
          if (directionQueue.current.length < 3) {
            directionQueue.current.push(dir)
          }
          return
        }
      }

      // 空格：开始 / 暂停
      if (e.key === ' ') {
        e.preventDefault()
        if (currentStatus === 'idle' || currentStatus === 'over') {
          startGame()
        } else {
          togglePause()
        }
        return
      }

      // Enter：重新开始
      if (e.key === 'Enter' && currentStatus === 'over') {
        e.preventDefault()
        startGame()
      }
    }

    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [startGame, togglePause])

  // ── rAF 生命周期 ──────────────────────────────────────
  //
  // 两个 useEffect 的职责分工：
  //
  // 【useEffect A】仅挂载时执行（空依赖 []）：
  //   - 画第一帧（idle 状态遮罩："🐍 贪吃蛇 — 按空格键开始"）
  //   - 注册组件卸载时的清理：取消残留的 requestAnimationFrame，防止内存泄漏
  //   - 不启动游戏循环（因为此时 status 是 idle）
  //
  // 【useEffect B】每次 status 变化时执行（依赖 [status]）：
  //   - running / paused：启动或恢复 rAF 循环，游戏开始运转
  //   - idle / over：停止 rAF 循环，画一帧静态画面后不再更新
  //   - 这样 idle 和 over 状态下完全不消耗 CPU（没有 rAF 循环在跑）
  //
  // 为什么要把 rAF 管理放在 useEffect 中？
  //   因为 startGame / togglePause 只修改 status React 状态，
  //   而启动/停止 rAF 是副作用（side effect），应该由 useEffect 来响应状态变化，
  //   这样保证 React 状态与 rAF 运行状态始终同步。

  /**
   * 【useEffect A】挂载时：绘制 idle 初始画面 + 注册卸载清理
   *
   * draw() 画出待开始遮罩，让用户看到"🐍 贪吃蛇"欢迎画面
   * 返回的清理函数在组件卸载时取消 rAF，防止继续回调已卸载的组件
   */
  useEffect(() => {
    // 挂载时绘制初始画面（idle 遮罩），不启动 rAF
    draw()
    // 仅在 unmount 时清理可能残留的 rAF
    return () => cancelAnimationFrame(animRef.current)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * 【useEffect B】status 变化时：管理 rAF 的启动和停止
   *
   * running / paused 状态：需要持续渲染
   *   - 先取消旧的 rAF（防止重复启动导致越来越快）
   *   - 重置 lastMoveRef 为 0（防止暂停恢复后蛇瞬间移动，因为上次移动时间戳是旧的）
   *   - 启动新的 rAF 循环
   *
   * idle / over 状态：不需要连续渲染，只需一帧静态画面
   *   - 取消 rAF（停止消耗 CPU）
   *   - 调用 draw() 画一帧最终画面（结束遮罩或待开始遮罩）
   */
  useEffect(() => {
    if (status === 'running' || status === 'paused') {
      // 启动/恢复 rAF 循环
      cancelAnimationFrame(animRef.current)
      lastMoveRef.current = 0 // 防止暂停恢复后瞬间移动
      animRef.current = requestAnimationFrame(gameLoop)
    } else {
      // idle / over：停止 rAF，绘制静态画面
      cancelAnimationFrame(animRef.current)
      draw()
    }
    // gameLoop / draw 是稳定 callback，无需列入 deps
  }, [status]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── 渲染 ─────────────────────────────────────────────

  return (
    <div className="flex flex-col items-center gap-4">
      {/* 分数栏 */}
      <div className="flex gap-6">
        <Statistic
          title="🐍 当前得分"
          value={score}
          valueStyle={{ fontSize: 24, fontWeight: 'bold' }}
        />
        <Statistic
          title={<span><TrophyOutlined className="text-yellow-500 mr-1" />最高记录</span>}
          value={highScore}
          valueStyle={{ fontSize: 24, fontWeight: 'bold', color: '#faad14' }}
        />
      </div>

      {/* 游戏画布 */}
      <Card
        variant="borderless"
        styles={{ body: { padding: 12, display: 'flex', justifyContent: 'center' } }}
      >
        <canvas
          ref={canvasRef}
          width={CANVAS_SIZE}
          height={CANVAS_SIZE}
          style={{
            borderRadius: 8,
            display: 'block',
            maxWidth: '100%',
            height: 'auto',
          }}
        />
      </Card>

      {/* 控制按钮 */}
      <Space size="middle">
        {status === 'idle' || status === 'over' ? (
          <Button
            type="primary"
            size="large"
            icon={<PlayCircleOutlined />}
            onClick={startGame}
          >
            开始游戏
          </Button>
        ) : (
          <Button
            size="large"
            icon={status === 'running' ? <PauseCircleOutlined /> : <PlayCircleOutlined />}
            onClick={togglePause}
          >
            {status === 'running' ? '暂停' : '继续'}
          </Button>
        )}
        <Button
          size="large"
          icon={<ReloadOutlined />}
          onClick={restart}
          disabled={status === 'idle'}
        >
          重新开始
        </Button>
      </Space>

      {/* 操作说明 */}
      <Card variant="borderless" size="small" className="w-full max-w-md">
        <div className="text-center text-sm text-gray-500 dark:text-gray-400 space-y-1">
          <div className="font-semibold mb-2">🎮 操作说明</div>
          <div className="flex justify-center gap-1">
            <kbd className="px-2 py-0.5 bg-gray-100 dark:bg-gray-700 rounded text-xs font-mono">
              <CaretUpOutlined />
            </kbd>
            <kbd className="px-2 py-0.5 bg-gray-100 dark:bg-gray-700 rounded text-xs font-mono">
              <CaretDownOutlined />
            </kbd>
            <kbd className="px-2 py-0.5 bg-gray-100 dark:bg-gray-700 rounded text-xs font-mono">
              <CaretLeftOutlined />
            </kbd>
            <kbd className="px-2 py-0.5 bg-gray-100 dark:bg-gray-700 rounded text-xs font-mono">
              <CaretRightOutlined />
            </kbd>
            <span className="mx-1">或</span>
            <kbd className="px-1.5 py-0.5 bg-gray-100 dark:bg-gray-700 rounded text-xs font-mono">W</kbd>
            <kbd className="px-1.5 py-0.5 bg-gray-100 dark:bg-gray-700 rounded text-xs font-mono">A</kbd>
            <kbd className="px-1.5 py-0.5 bg-gray-100 dark:bg-gray-700 rounded text-xs font-mono">S</kbd>
            <kbd className="px-1.5 py-0.5 bg-gray-100 dark:bg-gray-700 rounded text-xs font-mono">D</kbd>
          </div>
          <div className="mt-2">
            <kbd className="px-2 py-0.5 bg-gray-100 dark:bg-gray-700 rounded text-xs font-mono">空格</kbd>
            <span className="mx-1">暂停 / 继续</span>
            <span className="mx-2">|</span>
            <kbd className="px-2 py-0.5 bg-gray-100 dark:bg-gray-700 rounded text-xs font-mono">Enter</kbd>
            <span className="mx-1">重新开始</span>
          </div>
        </div>
      </Card>
    </div>
  )
}

// ── Canvas 辅助：绘制圆角矩形 ──────────────────────────

/**
 * 在 Canvas 上绘制一个圆角矩形路径（不填充，仅定义路径）
 *
 * 为什么不用 CanvasRenderingContext2D.roundRect()？
 *   roundRect() 是较新的 API（Chrome 99+，2022年），部分旧浏览器不支持
 *   使用 arcTo() 手动绘制圆角矩形有更好的兼容性
 *
 * arcTo() 的用法说明（这个 API 不太直观）：
 *   arcTo(x1, y1, x2, y2, r) 的意思是：
 *   "从当前位置，画一条直线到 (x1,y1) 再拐弯到 (x2,y2)，
 *    拐弯处用半径为 r 的圆弧过渡"
 *   它不是直接"画一个圆弧"——它画的是两条直线的圆角过渡
 *
 * 路径绘制顺序（以矩形左上角为例）：
 *   1. moveTo(x + r, y)         — 从左上角偏右的位置出发（避开圆角区域）
 *   2. lineTo(x + w - r, y)     — 画上边（到右上角圆角前停）
 *   3. arcTo(x+w, y, x+w, y+r, r) — 右上角拐弯：从"右"转到"下"
 *   4. lineTo(x + w, y + h - r) — 画右边
 *   5. arcTo(x+w, y+h, x+w-r, y+h, r) — 右下角拐弯
 *   ... 依此类推，画满四个角后 closePath() 闭合
 *
 * 调用方式：先调用 roundRect() 定义路径，再调用 ctx.fill() 或 ctx.stroke()
 *
 * @param ctx  - Canvas 2D 绘图上下文
 * @param x, y - 矩形左上角坐标
 * @param w, h - 矩形宽高
 * @param r    - 圆角半径
 */
function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.arcTo(x + w, y, x + w, y + r, r)
  ctx.lineTo(x + w, y + h - r)
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r)
  ctx.lineTo(x + r, y + h)
  ctx.arcTo(x, y + h, x, y + h - r, r)
  ctx.lineTo(x, y + r)
  ctx.arcTo(x, y, x + r, y, r)
  ctx.closePath()
}

export default SnakeGame
