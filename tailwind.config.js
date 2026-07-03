/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/renderer/**/*.{js,ts,jsx,tsx,html}'],
  theme: {
    extend: {}
  },
  plugins: [],
  // 避免和 Ant Design 的样式冲突
  corePlugins: {
    preflight: false
  }
}
