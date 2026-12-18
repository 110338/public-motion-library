#!/bin/bash
# 一键启动公共动作库投稿原型。
# 优先使用系统 Node.js 22+；没有时自动回退到本机 DeepSeek Harness 自带运行时。
set -euo pipefail
cd "$(dirname "$0")"
PORT="${PORT:-4318}"
NODE_BIN=""
NODE_NEEDS_ELECTRON_FLAG=0

if command -v node >/dev/null 2>&1; then
  NODE_BIN="$(command -v node)"
else
  for candidate in \
    "${DSH_NODE_EXECUTABLE:-}" \
    "/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness" \
    "$HOME/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness"; do
    if [ -n "$candidate" ] && [ -x "$candidate" ]; then
      NODE_BIN="$candidate"
      NODE_NEEDS_ELECTRON_FLAG=1
      break
    fi
  done
fi

if [ -z "$NODE_BIN" ]; then
  echo "未找到 Node.js 22+。请先安装 Node.js，或在这台安装了 DeepSeek Harness 的机器上运行。"
  exit 1
fi

if [ "$NODE_NEEDS_ELECTRON_FLAG" = "1" ]; then
  export ELECTRON_RUN_AS_NODE=1
fi

# 稍等服务起来后用默认浏览器打开界面（不会阻止服务运行）。
(
  sleep 1.2
  if [ "${MOTION_NO_OPEN:-0}" != "1" ] && command -v open >/dev/null 2>&1; then
    open "http://127.0.0.1:${PORT}/" >/dev/null 2>&1 || true
  fi
) >/dev/null 2>&1 &

exec "$NODE_BIN" server.mjs "$@"
