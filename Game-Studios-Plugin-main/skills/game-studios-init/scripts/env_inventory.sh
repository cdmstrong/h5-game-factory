#!/bin/sh
# env_inventory.sh — machine environment inventory for game-studios-init.
#
# Run with bash:  bash "$SKILL_DIR/scripts/env_inventory.sh" [--no-launch] [WORKSPACE_DIR]
#
# WORKSPACE_DIR (default: current directory) anchors the "workspace-nearby"
# scans: the directory itself, its parent, and its grandparent are scanned
# IN ADDITION to the drive roots (deeper, and catches installs that live next
# to the project — e.g. a portable Godot checkout kept in ../godot/).
#
# Read-only diagnostic EXCEPT one action: if Blender is installed but not
# running it is launched (the MCP addon socket only exists while Blender is
# open). Pass --no-launch to suppress. Never writes to the workspace.
#
# Sections:
#   1. Game engines   — Godot / Unity / Unreal installs; if none, recommends
#                       https://godotengine.org/download
#   2. Blender MCP    — bridge CLI + addon socket on 127.0.0.1:9876; if the
#                       socket is down, walks the installed/running/relaunch
#                       ladder; final fallback points the user at
#                       https://www.blender.org/lab/mcp-server/

set -u

NO_LAUNCH=0
WS=""
for arg in "$@"; do
  case "$arg" in
    --no-launch) NO_LAUNCH=1 ;;
    -h|--help) sed -n '2,12p' "$0" | sed 's/^# \?//'; exit 0 ;;
    *) if [ -z "$WS" ]; then WS="$arg"; else printf 'error: unexpected argument: %s\n' "$arg" >&2; exit 1; fi ;;
  esac
done
if ! WS="$(cd "${WS:-$PWD}" 2>/dev/null && pwd)"; then
  printf 'warning: workspace dir not found, using current directory\n' >&2
  WS="$PWD"
fi

OS=$(uname -s 2>/dev/null || echo unknown)
case "$OS" in
  MINGW*|MSYS*|CYGWIN*) HOST_OS=windows ;;
  Darwin)               HOST_OS=mac ;;
  Linux*)               HOST_OS=linux ;;
  *)                    HOST_OS=other ;;
esac

say() { printf '%s\n' "$*"; }
hdr() { say ""; say "―― $* ――"; }
ind() { printf '    %s\n' "$*"; }
warn() { printf '    [!] %s\n' "$*"; }
ok()   { printf '    [+] %s\n' "$*"; }
bad()  { printf '    [-] %s\n' "$*"; }

# POSIX-path helper: on Git Bash, Windows env vars hold backslash paths.
p() {
  _p_val="$1"
  if [ "$HOST_OS" = windows ] && command -v cygpath >/dev/null 2>&1; then
    cygpath -u "$_p_val" 2>/dev/null || printf '%s' "$_p_val"
  else
    printf '%s' "$_p_val"
  fi
}

# TCP probe via bash's /dev/tcp (this script is documented to run under bash).
port_open() {
  ( exec 3<>"/dev/tcp/$1/$2" ) 2>/dev/null && return 0
  return 1
}

# ── 3. Open Design (design MCP) — defined here, called from the main flow ─
# Windows-only auto-discovery (registry + named pipes); other hosts: the user
# configures the open-design MCP manually per https://open-design.ai
run_opendesign() {
  hdr "3. Open Design / MCP (Windows-only auto-discovery)"
  od_install=""
  if [ "$HOST_OS" = windows ] && command -v reg >/dev/null 2>&1; then
    for hive in 'HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\Open Design-release-stable-win' \
                'HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\Open Design-release-stable-win'; do
      loc="$(MSYS_NO_PATHCONV=1 reg query "$hive" /v InstallLocation 2>/dev/null | grep REG_SZ | sed 's/.*REG_SZ *//' | tr -d '\r')"
      if [ -n "$loc" ] && [ -f "$(p "$loc")/Open Design.exe" ]; then od_install="$(p "$loc")"; break; fi
    done
  fi
  if [ -z "$od_install" ] && [ "$HOST_OS" = windows ] && [ -n "${LOCALAPPDATA:-}" ]; then
    cand="$(p "$LOCALAPPDATA")/Programs/Open Design"
    [ -f "$cand/Open Design.exe" ] && od_install="$cand"
  fi
  if [ -z "$od_install" ]; then
    if [ "$HOST_OS" = windows ]; then
      bad "Open Design desktop app not detected (optional design MCP; ignored)"
    else
      bad "Open Design auto-discovery not supported on this OS — configure the open-design MCP manually per https://open-design.ai (optional)"
    fi
    return 0
  fi
  ok "Open Design installed: $od_install"
  od_pipes="$(ELECTRON_RUN_AS_NODE=1 "$od_install/Open Design.exe" -e "console.log(require('fs').readdirSync('\\\\\\\\.\\\\pipe\\\\').filter(function(f){return f.indexOf('open-design-sidecar')===0}).length)" 2>/dev/null | tr -d '\r')"
  if [ "${od_pipes:-0}" -gt 0 ] 2>/dev/null; then
    ok "sidecar live ($od_pipes pipe(s)) — MCP usable via the plugin's open-design-windows server"
  else
    warn "Open Design is not running — start it to enable its MCP (the plugin's open-design-windows server discovers the pipe automatically)"
  fi
  return 0
}

# ── 1. Game engines ───────────────────────────────────────────────────────
FOUND_ENGINE=""

check_godot() {
  found=""
  for exe in godot godot4 godot4.4 godot4.3; do
    command -v "$exe" >/dev/null 2>&1 && { found="$(command -v "$exe")"; break; }
  done
  candidates=""
  if [ "$HOST_OS" = windows ]; then
    for base in "$(p "${LOCALAPPDATA:-}/Programs")" "$(p "${PROGRAMFILES:-}")"; do
      [ -d "$base" ] && candidates="$candidates $(find "$base" -maxdepth 2 -iname 'Godot*.exe' 2>/dev/null)"
    done
    # workspace-nearby first (deeper than the drive scan reaches)
    for wsd in "$WS" "$WS/.." "$WS/../.."; do
      [ -d "$wsd" ] || continue
      candidates="$candidates $(find "$wsd" -maxdepth 4 \( -iname Windows -o -iname 'Windows.old' -o -iname Users -o -iname node_modules \) -prune -o -iname 'Godot*.exe' -print 2>/dev/null)"
    done
    # portable installs live anywhere — scan drive roots (pruned, depth 4)
    for d in $(for L in c d e f g h i j k l m n o p q r s t u v w x y z; do [ -d "/$L" ] && printf '/%s ' "$L"; done); do
      candidates="$candidates $(find "$d" -maxdepth 4 \( -iname Windows -o -iname 'Windows.old' -o -iname Users \) -prune -o -iname 'Godot*.exe' -print 2>/dev/null)"
    done
  elif [ "$HOST_OS" = mac ]; then
    candidates="$(find /Applications -maxdepth 2 -iname 'Godot*.app' 2>/dev/null)"
  else
    candidates="$(command -v godot 2>/dev/null || true)"
  fi
  for c in $candidates; do
    found="$c"; break
  done
  [ -n "$found" ] || return 1
  found="$(cd "$(dirname "$found")" 2>/dev/null && pwd)/$(basename "$found")"
  # prefer the console wrapper for a clean --version read on Windows
  ver_exe="$found"
  case "$found" in
    *_console.exe) ;;
    *.exe) [ -f "${found%.exe}_console.exe" ] && ver_exe="${found%.exe}_console.exe" ;;
  esac
  ver="$("$ver_exe" --version 2>/dev/null | head -1)"
  ok "Godot: $found ${ver:+(v$ver)}"
  FOUND_ENGINE="godot"
  return 0
}

check_unity() {
  editors=""
  if [ "$HOST_OS" = windows ]; then
    for hub in "$(p "${PROGRAMFILES:-}/Unity/Hub/Editor")" "$(p "${LOCALAPPDATA:-}/Programs/Unity/Hub/Editor")" "$(p "${PROGRAMFILES:-}/Unity/Editor")"; do
      [ -d "$hub" ] && editors="$editors $(find "$hub" -maxdepth 3 -name 'Unity.exe' 2>/dev/null)"
    done
  elif [ "$HOST_OS" = mac ]; then
    [ -d /Applications/Unity ] && editors="$(find /Applications/Unity -maxdepth 4 -name 'Unity.app' 2>/dev/null)"
  else
    [ -d "$HOME/Unity/Hub/Editor" ] && editors="$(find "$HOME/Unity/Hub/Editor" -maxdepth 3 -name Unity 2>/dev/null)"
  fi
  [ -n "$(printf '%s' "$editors" | tr -d ' ')" ] || return 1
  for e in $editors; do
    ok "Unity: $e"
    FOUND_ENGINE="unity"
  done
  return 0
}

check_unreal() {
  dirs=""
  if [ "$HOST_OS" = windows ]; then
    for hive in 'HKLM\SOFTWARE\EpicGames\Unreal Engine' 'HKCU\SOFTWARE\EpicGames\Unreal Engine'; do
      q="$(MSYS_NO_PATHCONV=1 reg query "$hive" /s /v InstalledDirectory 2>/dev/null || true)"
      dirs="$dirs $(printf '%s\n' "$q" | grep 'InstalledDirectory' | awk '{print $NF}' | tr -d '\r')"
    done
  elif [ "$HOST_OS" = mac ]; then
    [ -d "/Users/Shared/Epic Games" ] && dirs="$(find "/Users/Shared/Epic Games" -maxdepth 1 -name 'UE_*' 2>/dev/null)"
  fi
  hit=0
  for d in $dirs; do
    [ -d "$d" ] || continue
    ok "Unreal Engine: $d"
    FOUND_ENGINE="unreal"
    hit=1
  done
  return $((1 - hit))
}

hdr "1. Game engines"
check_godot || true
check_unity || true
check_unreal || true
if [ -z "$FOUND_ENGINE" ]; then
  bad "no game engine detected on this machine"
  ind "recommendation: install Godot (free, open source) — https://godotengine.org/download"
else
  ok "engines detected: $FOUND_ENGINE"
fi

# ── 2. Blender + MCP ──────────────────────────────────────────────────────
BLENDER_URL="https://www.blender.org/lab/mcp-server/"
MCP_PORT=9876
BLENDER_EXE=""

find_blender() {
  if command -v blender >/dev/null 2>&1; then BLENDER_EXE="$(command -v blender)"; return 0; fi
  if [ "$HOST_OS" = windows ]; then
    # default file-association target of .blend files records the exe path
    for hive in 'HKCU\SOFTWARE\Classes\blendfile\shell\open\command' 'HKLM\SOFTWARE\Classes\blendfile\shell\open\command'; do
      v="$(MSYS_NO_PATHCONV=1 reg query "$hive" /ve 2>/dev/null | grep REG_SZ | sed 's/.*REG_SZ *//; s/"%1".*//; s/"//g' | tr -d '\r')"
      if [ -n "$v" ] && [ -f "$(p "$v")" ]; then BLENDER_EXE="$(p "$v")"; return 0; fi
    done
    for exe in $(find "$(p "${PROGRAMFILES:-}/Blender Foundation")" -maxdepth 2 -name blender.exe 2>/dev/null); do
      BLENDER_EXE="$exe"; return 0
    done
  elif [ "$HOST_OS" = mac ]; then
    [ -x /Applications/Blender.app/Contents/MacOS/Blender ] && { BLENDER_EXE=/Applications/Blender.app/Contents/MacOS/Blender; return 0; }
  else
    for exe in /usr/bin/blender /usr/local/bin/blender /snap/bin/blender; do
      [ -x "$exe" ] && { BLENDER_EXE="$exe"; return 0; }
    done
  fi
  return 1
}

blender_running() {
  if [ "$HOST_OS" = windows ]; then
    tasklist 2>/dev/null | grep -qi 'blender\.exe'
  else
    pgrep -x blender >/dev/null 2>&1 || pgrep -x Blender >/dev/null 2>&1
  fi
}

launch_blender() {
  if [ "$NO_LAUNCH" = 1 ]; then
    ind "(--no-launch: not starting Blender)"
    return 1
  fi
  [ -n "$BLENDER_EXE" ] || return 1
  ind "starting Blender ..."
  if [ "$HOST_OS" = windows ]; then
    cmd //c start "" "$(cygpath -w "$BLENDER_EXE" 2>/dev/null || echo "$BLENDER_EXE")" >/dev/null 2>&1
  elif [ "$HOST_OS" = mac ]; then
    open -a Blender >/dev/null 2>&1
  else
    setsid "$BLENDER_EXE" >/dev/null 2>&1 &
  fi
  # the addon socket only appears once Blender is up; wait up to ~24s
  i=0
  while [ $i -lt 12 ]; do
    sleep 2; i=$((i + 1))
    port_open 127.0.0.1 "$MCP_PORT" && return 0
  done
  return 1
}

hdr "2. Blender / MCP"
bridge_ok=0
if command -v blender-mcp >/dev/null 2>&1; then
  ok "blender-mcp bridge on PATH: $(command -v blender-mcp)"
else
  warn "blender-mcp CLI not on PATH (the .mcp.json server needs it; pip install blender-mcp)"
fi
if port_open 127.0.0.1 "$MCP_PORT"; then
  ok "Blender MCP addon socket listening on 127.0.0.1:$MCP_PORT — MCP usable now"
  bridge_ok=1
else
  bad "nothing listening on 127.0.0.1:$MCP_PORT (Blender addon socket down)"
  if find_blender; then
    ok "Blender installed: $BLENDER_EXE"
    if blender_running; then
      warn "Blender is running but the MCP addon socket is not — enable the MCP addon (Edit > Preferences > Add-ons) or press its Start server button, then retry"
    else
      if launch_blender; then
        ok "Blender started and MCP socket came up on 127.0.0.1:$MCP_PORT"
        bridge_ok=1
      else
        warn "retried after launching Blender — socket still down; if you need Blender, start it and enable the MCP addon per: $BLENDER_URL"
      fi
    fi
  else
    bad "Blender is not installed; if you need it (3D modeling), set it up per: $BLENDER_URL"
  fi
fi

run_opendesign

say ""
say "Inventory finished."
exit 0
