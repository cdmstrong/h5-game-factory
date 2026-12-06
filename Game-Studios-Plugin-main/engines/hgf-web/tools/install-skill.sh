#!/usr/bin/env bash
# 安装/更新 h5-game-factory skill：~/.claude/skills/h5-game-factory -> <factory>/skills/h5-game-factory
#
# 用法：
#   bash tools/install-skill.sh              # 安装到默认 ~/.claude/skills/h5-game-factory
#   bash tools/install-skill.sh --check      # 只检查链接是否指向当前工厂
#   H5_SKILLS_DIR=/path/skills bash tools/install-skill.sh

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SOURCE="$ROOT/skills/h5-game-factory"
TARGET="${H5_SKILLS_DIR:-$HOME/.claude/skills}/h5-game-factory"
CHECK_ONLY=0

[ "${1:-}" = "--check" ] && CHECK_ONLY=1

if [ ! -f "$SOURCE/SKILL.md" ]; then
	echo "找不到 skill 源：$SOURCE/SKILL.md" >&2
	exit 1
fi

if [ "$CHECK_ONLY" -eq 1 ]; then
	if [ -L "$TARGET" ]; then
		link="$(readlink "$TARGET")"
		if [ "$link" = "$SOURCE" ]; then
			echo "OK: $TARGET -> $SOURCE"
			exit 0
		fi
		echo "链接指向不同源：$TARGET -> $link（期望 $SOURCE）" >&2
		exit 1
	fi
	if [ -d "$TARGET" ]; then
		echo "目标仍是真实目录，不是软链接：$TARGET" >&2
		exit 1
	fi
	echo "未安装：$TARGET" >&2
	exit 1
fi

mkdir -p "$(dirname "$TARGET")"

if [ -L "$TARGET" ]; then
	current="$(readlink "$TARGET")"
	if [ "$current" != "$SOURCE" ]; then
		unlink "$TARGET"
		ln -s "$SOURCE" "$TARGET"
		echo "已更新软链接：$TARGET -> $SOURCE"
	else
		echo "软链接已是最新：$TARGET -> $SOURCE"
	fi
elif [ -e "$TARGET" ]; then
	echo "目标已存在且不是软链接，拒绝覆盖：$TARGET" >&2
	echo "请先手工移走旧目录（例如 mv \"$TARGET\" \"$TARGET.bak\"），再重跑。" >&2
	exit 1
else
	ln -s "$SOURCE" "$TARGET"
	echo "已创建软链接：$TARGET -> $SOURCE"
fi
