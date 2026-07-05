import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // 全局设置
    globals: true,
    // 测试环境（Node 环境，因为 database.ts 是后端代码）
    environment: 'node',
    // 测试文件目录
    include: ['src/__tests__/**/*.test.ts'],
    // 排除 Electron 相关文件
    exclude: ['node_modules', 'out'],
  },
})
