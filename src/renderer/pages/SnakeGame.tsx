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

const GRID_SIZE = 20
const CELL_SIZE = 20 // canvas = 400 × 400
const CANVAS_SIZE = GRID_SIZE * CELL_SIZE

const INITIAL_SNAKE: Point[] = [
  { x: 10, y: 10 },
  { x: 9, y: 10 },
  { x: 8, y: 10 },
]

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

  // HiDPI canvas 初始化：根据设备像素比放大绘制缓冲区，避免模糊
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
  // rAF 仅在 running / paused 时运行，idle / over 停止以节省资源

  useEffect(() => {
    // 挂载时绘制初始画面（idle 遮罩），不启动 rAF
    draw()
    // 仅在 unmount 时清理可能残留的 rAF
    return () => cancelAnimationFrame(animRef.current)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // status 变化时管理 rAF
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
