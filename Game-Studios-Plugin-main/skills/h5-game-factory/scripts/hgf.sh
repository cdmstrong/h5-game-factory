#!/usr/bin/env bash
# h5-game-factory 的薄包装：先定位工厂，再转给工厂自己的工具。
#
#   hgf.sh factory | version                  # 打印工厂根 / 框架版本
#   hgf.sh ccgs-factory | ccgs-version        # 打印 ccgs submodule 路径 / 版本
#   hgf.sh new <模板> <目标目录> <游戏名> [--ccgs] [--profile minimal|standard|full]
#   hgf.sh templates                          # 列出可选模板
#   hgf.sh verify <项目目录>                  # 该项目 scripts/ 下全部 verify 脚本
#   hgf.sh arch                               # 分层校验
#   hgf.sh check                              # 所有模板漂移检查（--check）
#   hgf.sh sync                               # 刷进所有模板
#   hgf.sh release [--no-e2e]                 # 同步 + 单测 + 浏览器验收
#   hgf.sh ccgs-init <项目目录> [选项]           # 已有项目首次安装 CCGS harness
#   hgf.sh ccgs-sync <项目目录> [选项]         # CCGS harness 安装/升级/回滚
#   hgf.sh ccgs-check <项目目录>              # CCGS harness 漂移检查
#   hgf.sh harness                            # 打印 docs/HARNESS.md 路径
#
# 相对路径按工厂根解析。工厂定位规则见 find_factory。

set -euo pipefail

find_factory() {
	# 显式覆盖：适合测试/多版本；未设置时 100% 靠 plugin 自身定位，不依赖外部目录。
	if [ -n "${H5_FACTORY:-}" ] && [ -f "$H5_FACTORY/framework/hgf/HGF_VERSION.txt" ]; then
		(cd "$H5_FACTORY" && pwd)
		return 0
	fi
	# 插件自包含：只从脚本自身位置找引擎。
	# 本脚本在 <plugin>/skills/h5-game-factory/scripts/，引擎根在 <plugin>/engines/hgf-web/。
	local here plugin_engine
	here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
	plugin_engine="$(cd "$here/../../../engines/hgf-web" 2>/dev/null && pwd || true)"
	if [ -n "$plugin_engine" ] && [ -f "$plugin_engine/framework/hgf/HGF_VERSION.txt" ]; then
		printf '%s\n' "$plugin_engine"
		return 0
	fi
	echo "找不到 plugin 内置引擎：$(dirname "$here")/../../engines/hgf-web（请确认 plugin 完整复制）" >&2
	return 1
}

GF="$(find_factory)"
CCGS="$GF/ccgs"

case "${1:-help}" in
	factory)
		printf '%s\n' "$GF"
		;;
	version)
		printf 'hgf %s\n' "$(cat "$GF/framework/hgf/HGF_VERSION.txt")"
		;;
	ccgs-factory)
		if [ -e "$CCGS/.git" ]; then
			printf '%s\n' "$CCGS"
		else
			echo "ccgs submodule 未初始化：$CCGS" >&2
			return 1
		fi
		;;
	ccgs-version)
		if [ ! -e "$CCGS/.git" ]; then
			echo "ccgs submodule 未初始化：$CCGS" >&2
			return 1
		fi
		git -C "$CCGS" rev-parse --short HEAD
		;;
	templates)
		ls -1 "$GF/templates"
		;;
	new)
		shift
		if [ "$#" -lt 3 ]; then
			echo "用法：hgf.sh new <模板> <目标目录> <游戏名> [--ccgs] [--profile minimal|standard|full] [--no-git]" >&2
			return 2
		fi
		template="$1"; out="$2"; name="$3"; shift 3
		extra=()
		ccgs_requested=0
		for arg in "$@"; do
			case "$arg" in
				--ccgs) ccgs_requested=1 ;;
			esac
			extra+=("$arg")
		done
		if [ "$ccgs_requested" -eq 1 ] && [ ! -e "$CCGS/.git" ]; then
			echo "ccgs submodule 未初始化：$CCGS" >&2
			return 1
		fi
		node "$GF/tools/new-game.mjs" --template "$template" --out "$out" --name "$name" "${extra[@]}"
		;;
	verify)
		PROJ="$2"
		cd "$PROJ"
		for script in scripts/verify*.cjs; do
			[ -f "$script" ] || continue
			echo "=== $script ==="
			node "$script"
		done
		;;
	arch)
		node "$GF/tools/validate-architecture.mjs"
		;;
	check)
		node "$GF/tools/hgf-sync.mjs" --all --check
		;;
	sync)
		node "$GF/tools/hgf-sync.mjs" --all
		;;
	release)
		shift
		node "$GF/tools/hgf-release.mjs" "$@"
		;;
	ccgs-init|ccgs-sync)
		mode="$1"
		shift
		if [ ! -e "$CCGS/.git" ]; then
			echo "ccgs submodule 未初始化：$CCGS" >&2
			return 1
		fi
		if [ "$#" -lt 1 ]; then
			echo "用法：hgf.sh $mode <项目目录> [--to <ref>|--check|--dry-run|--profile <level>]" >&2
			return 2
		fi
		if [ "$mode" = "ccgs-init" ]; then
			echo "首次安装 CCGS harness（底层使用 ccgs-sync）：$1"
		fi
		node "$GF/tools/ccgs-sync.mjs" "$@"
		;;
	ccgs-check)
		PROJ="${2:-}"
		if [ -z "$PROJ" ]; then
			echo "用法：hgf.sh ccgs-check <项目目录>" >&2
			return 2
		fi
		if [ ! -e "$CCGS/.git" ]; then
			echo "ccgs submodule 未初始化：$CCGS" >&2
			return 1
		fi
		node "$GF/tools/ccgs-sync.mjs" "$PROJ" --check
		;;
	harness)
		printf '%s\n' "$GF/docs/HARNESS.md"
		;;
	help|*)
		sed -n '2,18p' "$0"
		;;
esac
