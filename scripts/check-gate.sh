#!/bin/bash
# Git Commit 质量门禁检查脚本
# 被 .git/hooks/pre-commit 调用，在每次 git commit 前自动执行
# 返回 0 = 放行，返回 1 = 拒绝

TEST_FILE=".claude/checks/test-pass.json"
QUALITY_FILE=".claude/checks/quality-pass.json"

# ── 第一关：通行证文件是否存在 ──
if [ ! -f "$TEST_FILE" ] || [ ! -f "$QUALITY_FILE" ]; then
  echo ""
  echo "⛔ 提交被拦截：缺少质量通行证"
  echo ""
  echo "   你的代码没有经过测试和质量审查，不能直接提交。"
  echo "   请先对我说：帮我提交代码"
  echo "   我会自动运行检查，通过后再提交。"
  echo ""
  exit 1
fi

# ── 第二关：通行证是否标记为通过 ──
TEST_PASSED=$(grep -o '"passed"[[:space:]]*:[[:space:]]*true' "$TEST_FILE")
QUALITY_PASSED=$(grep -o '"passed"[[:space:]]*:[[:space:]]*true' "$QUALITY_FILE")

if [ -z "$TEST_PASSED" ] || [ -z "$QUALITY_PASSED" ]; then
  echo ""
  echo "⛔ 提交被拦截：质量检查未通过"
  echo ""
  echo "   测试或质量审查没有通过。"
  echo "   请查看 .claude/checks/ 下的报告了解详情。"
  echo "   修复问题后，对我说：帮我提交代码"
  echo ""
  exit 1
fi

# ── 第三关：通行证是否过期（源码在签发后有修改）──
# 比较通行证时间 vs src/ 目录下最新文件的修改时间
NEWEST_SRC=$(find src/ -type f \( -name "*.ts" -o -name "*.tsx" \) -exec stat -c %Y {} \; 2>/dev/null | sort -rn | head -1)
PASS_TIME=$(stat -c %Y "$TEST_FILE" 2>/dev/null)

if [ -n "$NEWEST_SRC" ] && [ -n "$PASS_TIME" ] && [ "$NEWEST_SRC" -gt "$PASS_TIME" ]; then
  echo ""
  echo "⛔ 提交被拦截：通行证已过期"
  echo ""
  echo "   通行证签发之后，源代码又有修改。"
  echo "   请重新对我说：帮我提交代码"
  echo ""
  exit 1
fi

echo ""
echo "✅ 质量门禁通过"
echo ""
exit 0
