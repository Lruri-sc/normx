#!/usr/bin/env bash
# Explicit host-administrator setup and enrollment for optional PostgreSQL maintenance.
set -euo pipefail

# BEGIN GENERATED TERMINAL HELPERS
# shellcheck shell=bash
# Shared by the standalone scripts: the language of their messages and the normx command.
# Keep this file free of top-level work and optional runtime dependencies.

language_file=/etc/x-ui/language

# XUI_LANG wins for one run; without any choice the scripts speak Chinese.
detect_language() {
    local choice=""
    if [[ -n "${XUI_LANG:-}" ]]; then
        choice="$XUI_LANG"
    elif [[ "${TERM:-}" == linux ]]; then
        # The kernel's own console has no Chinese glyphs.
        choice=en
    elif [[ -r "$language_file" ]]; then
        read -r choice < "$language_file" || true
    fi
    case "${choice:-zh}" in
        zh*) language=zh ;;
        *) language=en ;;
    esac
}

# Every message is an "English" "Chinese" pair; L gives the half in use, msg prints it.
L() {
    if [[ "$language" == en ]]; then
        printf '%s' "$1"
    else
        printf '%s' "${2-$1}"
    fi
}

msg() {
    printf '%b\n' "$(L "$@")"
}

# The panel's commands answer in English, which the scripts match word for word; this is for the screen.
panel_words() {
    if [[ "$language" == en ]]; then
        cat
        return
    fi
    # A refused setting is printed and then logged, so the last step drops a line that repeats.
    sed '
s/^[0-9/]* [0-9:]* settings command failed: failed to set /failed to set /
s/^[0-9/]* [0-9:]* settings command failed: /设置失败：/
s/^[0-9/]* [0-9:]* certificate settings command failed: /证书设置失败：/
s/^current panel settings as follows:$/当前面板设置：/
s/^Warning: Panel is not secure with SSL$/警告：面板未启用 SSL，连接未加密/
s/^Panel is secure with SSL$/面板已启用 SSL/
s/^hasDefaultCredential: true$/默认登录凭据：使用中/
s/^hasDefaultCredential: false$/默认登录凭据：未使用/
s/^port: /端口：/
s/^webBasePath: /面板路径：/
s/^get current port failed, error info: /无法读取端口：/
s/^get webBasePath failed, error info: /无法读取面板路径：/
s/^get cert file failed, error info: /无法读取证书文件：/
s/^get key file failed, error info: /无法读取私钥文件：/
s/^get current user info failed, error info: /无法读取登录信息：/
s/^Port set successfully: /端口已设为 /
s/^[Ff]ailed to set port: /端口设置失败：/
s/^Username and password updated successfully$/用户名和密码已更新/
s/^Failed to update username and password: /用户名和密码更新失败：/
s/^Base URI path set successfully$/面板路径已设置/
s/^Failed to set base URI path: /面板路径设置失败：/
s/^Two-factor authentication reset successfully$/双重验证已关闭/
s/^Failed to reset two-factor authentication: /双重验证关闭失败：/
s/^[Ff]ailed to set listen IP: /监听 IP 设置失败：/
s/^Settings successfully reset\.$/设置已恢复默认/
s/^Failed to reset settings: /设置未能恢复默认：/
s/^Could not check the inbounds against the default panel ports: /无法检查入站是否占用面板的默认端口：/
s/^Warning: inbound \(.*\) cannot start: /警告：入站 \1 无法启动：/
s/^Xray will not start until that inbound or the panel uses another port\.$/该入站或面板改用其他端口后，Xray 才能启动/
s/^set certificate public key success$/面板证书文件已设置/
s/^set certificate private key success$/面板私钥文件已设置/
s/^set certificate for subscription public key success$/订阅证书文件已设置/
s/^set certificate for subscription private key success$/订阅私钥文件已设置/
s/^set certificate public key failed: /面板证书文件设置失败：/
s/^set certificate private key failed: /面板私钥文件设置失败：/
s/^set certificate for subscription public key failed: /订阅证书文件设置失败：/
s/^set certificate for subscription private key failed: /订阅私钥文件设置失败：/
s/^Start migrating database\.\.\.$/开始迁移数据库…/
s/^Migration done!$/数据库迁移完成/
s/^migration failed: /迁移失败：/
s/^dump failed: /导出失败：/
s/^restore failed: /恢复失败：/
s/^Dumped \(.*\) -> /已导出 \1 -> /
s/^Restored \(.*\) -> /已恢复 \1 -> /
s/：web port \([0-9]*\) is not a valid port: use 1-65535$/：端口 \1 无效，请使用 1-65535 之间的端口/
s/：the panel.s web listener /：/
s/：cannot use port \([0-9]*\): it is already used by inbound \(.*\) on [^ ]*$/：端口 \1 已被入站 \2 占用/
s/：address \(".*"\) is not a valid IP$/：\1 不是有效的 IP/
s/：cannot listen on \(.*\): listen tcp .*; use an address .*$/：无法监听 \1，请使用这台服务器已有的 IP/
s/：port \([0-9]*\) (tcp) already used by this panel.s own web listener on .*$/：端口 \1 已被面板占用/
s/：port \([0-9]*\) (tcp) already used by this panel.s own subscription listener on .*$/：端口 \1 已被面板的订阅服务占用/
s/：username can not be longer than \([0-9]*\) bytes$/：用户名不能超过 \1 字节/
G
/^\(.*\)\n\1$/d
s/\n.*//
h
'
}

# The panel's own command line, without the line it logs for every ordinary use of its database.
panel_raw() {
    {
        # shellcheck disable=SC2154
        "${xui_folder}/x-ui" "$@" 2>&1 >&3 3>&- | sed -E \
            '/ database maintenance: pid=[0-9]+ (lock_wait_ms=[0-9]+ acquired=true|database is in use .*using shared access)$/d' >&2
        return "${PIPESTATUS[0]}"
    } 3>&1
}

# Runs one of the panel's commands in the chosen language, keeping its exit status.
panel_cli() {
    panel_raw "$@" | panel_words
    return "${PIPESTATUS[0]}"
}

save_language() {
    (umask 077 && mkdir -p "${language_file%/*}") && printf '%s\n' "$1" > "$language_file" && detect_language
}

# Speaks both languages, since the reader may know only one of them.
ask_language() {
    local answer default=1
    [[ "$language" != en ]] || default=2
    printf '语言 / Language\n  1. 中文\n  2. English\n'
    while read -rp "请选择 / Choose [${default}]: " answer; do
        case "${answer:-$default}" in
            1) save_language zh; return ;;
            2) save_language en; return ;;
        esac
        printf '请输入 1 或 2 / Enter 1 or 2\n'
    done
    return 1
}

# The first install or update settles the language: XUI_LANG, or a question when somebody is there.
settle_language() {
    local unattended="$1"
    [[ ! -e "$language_file" ]] || return 0
    if [[ -n "${XUI_LANG:-}" ]]; then
        save_language "$language"
    elif [[ "$unattended" == 0 && "${TERM:-}" != linux ]]; then
        ask_language
    fi
}

owns_normx_command() {
    [[ "$(readlink /usr/bin/normx 2> /dev/null)" == /usr/bin/x-ui ]]
}

# normx is the menu under the project's name; another program already called normx is left alone.
link_normx_command() {
    if [[ -f /usr/bin/x-ui && ! -e /usr/bin/normx ]] || owns_normx_command; then
        ln -sfn /usr/bin/x-ui /usr/bin/normx
    fi
}
# END GENERATED TERMINAL HELPERS
detect_language

STATE_DIR=${XUI_PG_MAINTENANCE_STATE_DIR:-/etc/3x-ui/postgres-maintenance}
RUNNER_BIN=/usr/local/libexec/3x-ui-pg-maintenance
PANEL_BIN=/usr/local/x-ui/x-ui
UNIT_DIR=/etc/systemd/system
RUNNER_USER=xui-pg-maintenance
SCRIPT_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
UNIT_SRC="$SCRIPT_DIR/../deploy/postgres-maintenance"
PROVISION=false
ENABLE_TIMER=false
ENABLE_SETTING=false
SHOW_STATUS=false
UNINSTALL=false
SETUP_DIR=""

usage() {
  if [[ "$language" != en ]]; then
    cat <<'EOF'
用法：sudo scripts/install-postgres-maintenance.sh [--provision] [--enable-timer] [--enable-setting]
      sudo scripts/install-postgres-maintenance.sh --status
      sudo scripts/install-postgres-maintenance.sh --uninstall

在使用 systemd 的 Debian/Ubuntu 宿主机上安装并登记独立的 PostgreSQL 维护程序
和固定的 systemd 定时器

  --provision       检查面板正在使用的本机 PostgreSQL 16-18，从已配置的 apt 源安装
                    缺少的 pg_repack（>=1.5.3）和 pgstattuple，设置所有者模式的
                    受限权限和最小的目录访问权限，然后登记维护程序
  --enable-timer    登记后启用并启动 3x-ui-pg-maintenance.timer
  --enable-setting  确认维护程序可以在当前目标上正常运行，然后通过面板的命令行只启用
                    postgresAutoMaintenanceEnabled（保留时间和其他设置）
  --status          显示宿主机设置、登记、定时器和维护程序的状态
  --uninstall       停止维护程序后删除服务和程序，保留冷却和恢复记录

不使用 --provision 时，不会安装软件包、扩展、角色或数据库权限，需要设置
XUI_PG_MAINTENANCE_DATA_DIR，并由数据库管理员事先配置好 pg_repack
EOF
    return
  fi
  cat <<'EOF'
Usage: sudo scripts/install-postgres-maintenance.sh [--provision] [--enable-timer] [--enable-setting]
       sudo scripts/install-postgres-maintenance.sh --status
       sudo scripts/install-postgres-maintenance.sh --uninstall

This explicit host-administration command installs and enrolls the independent
PostgreSQL maintenance runner and its fixed systemd timer on supported
Debian/Ubuntu hosts.

  --provision       preflight the active local PostgreSQL 16-18 panel backend,
                    install missing matching pg_repack (>=1.5.3) and pgstattuple
                    from configured apt sources, apply restricted owner-mode
                    grants and minimal traversal ACLs, then enroll the runner
  --enable-timer    enable and start 3x-ui-pg-maintenance.timer after enrollment
  --enable-setting  verify a fresh runner observation for the active target and
                    enable only postgresAutoMaintenanceEnabled via the panel CLI
                    (preserves schedule and all unrelated settings)
  --status          show host setup, enrollment, timer, and runner readiness status
  --uninstall       remove units and binary after stopping the runner, preserving
                    cooldown and recovery evidence

Without --provision, this command never installs packages, extensions, roles, or
database grants, and requires XUI_PG_MAINTENANCE_DATA_DIR and pg_repack already
configured by the database administrator.
EOF
}

die() { msg "error: $1" "错误：$2" >&2; exit 1; }
log() { msg "$@"; }

cleanup_on_exit() {
  if [[ -n "$SETUP_DIR" ]]; then
    rm -f -- "$SETUP_DIR/panel.dsn" "$SETUP_DIR/maintain.dsn"
    rmdir -- "$SETUP_DIR" 2>/dev/null || true
  fi
}
trap cleanup_on_exit EXIT

while (($#)); do
  case "$1" in
    --provision) PROVISION=true ;;
    --enable-timer) ENABLE_TIMER=true ;;
    --enable-setting) ENABLE_SETTING=true ;;
    --status) SHOW_STATUS=true ;;
    --uninstall) UNINSTALL=true ;;
    -h|--help) usage; exit 0 ;;
    *) die "unknown argument: $1" "无法识别的参数：$1" ;;
  esac
  shift
done

if [[ "$UNINSTALL" == true && ( "$PROVISION" == true || "$ENABLE_TIMER" == true || "$ENABLE_SETTING" == true || "$SHOW_STATUS" == true ) ]]; then
  die "--uninstall cannot be combined with setup or status flags" "--uninstall 不能与设置或状态参数同时使用"
fi
if [[ "$SHOW_STATUS" == true && ( "$PROVISION" == true || "$ENABLE_TIMER" == true || "$ENABLE_SETTING" == true ) ]]; then
  die "--status cannot be combined with setup flags" "--status 不能与设置参数同时使用"
fi

check_host_platform() {
  [[ $(uname -s) == Linux ]] || die "only Linux Debian/Ubuntu systemd hosts are supported" \
      "仅支持使用 systemd 的 Debian/Ubuntu 系统"
  [[ ! -f /.dockerenv && ! -f /run/.containerenv ]] || die "containers are unsupported" "不支持在容器中运行"
  if [[ -f /run/systemd/container ]]; then
    local container_type
    container_type=$(tr -d '[:space:]' </run/systemd/container)
    case "$container_type" in
      docker|podman|lxc|lxc-libvirt|systemd-nspawn) die "containers are unsupported ($container_type)" \
          "不支持在容器中运行（${container_type}）" ;;
    esac
  fi
  [[ -d /run/systemd/system ]] || die "systemd is required" "需要 systemd"
  if [[ -r /etc/os-release ]]; then
    # shellcheck disable=SC1091
    . /etc/os-release
    case "${ID:-} ${ID_LIKE:-}" in
      *debian*|*ubuntu*) ;;
      *) die "officially supported hosts are Debian and Ubuntu with systemd" \
          "仅支持使用 systemd 的 Debian 和 Ubuntu 系统" ;;
    esac
  else
    die "cannot identify Debian/Ubuntu host" "无法确认当前系统是否为 Debian/Ubuntu"
  fi
}

clear_inherited_pg_env() {
  local key
  while IFS='=' read -r key _; do
    if [[ "$key" == PG* ]]; then
      unset "$key" || return 1
    fi
  done < <(env)
}

# systemd's one-word answers.
unit_state() {
  case "$1" in
    enabled) L "enabled" "已启用" ;;
    disabled) L "disabled" "未启用" ;;
    active) L "active" "运行中" ;;
    inactive) L "inactive" "未运行" ;;
    activating) L "activating" "启动中" ;;
    deactivating) L "deactivating" "停止中" ;;
    reloading) L "reloading" "重新加载中" ;;
    failed) L "failed" "失败" ;;
    not-installed) L "not-installed" "未安装" ;;
    "") L "unknown" "未知" ;;
    *) printf '%s' "$1" ;;
  esac
}

# The panel reports in English; reason codes stay as they are, so they can be searched for.
print_panel_status() {
  if [[ "$language" == en ]]; then
    "$PANEL_BIN" pg-maint-status
    return
  fi
  "$PANEL_BIN" pg-maint-status | sed -E '
    /^(Panel readiness status|Last runner outcome): /{
      s/^(P.*): recovery_required/\1: 上次维护未完成/
      s/: disabled/: 未启用/
      s/: not_configured/: 未配置/
      s/: unsupported/: 当前环境不支持/
      s/: ready/: 就绪/
      s/: running/: 维护中/
      s/: skipped/: 上次检查时无需维护/
      s/: last_run_successful/: 上次维护成功/
      s/: not_due/: 未到维护时间/
      s/: healthy/: 无需维护/
      s/: cooldown_active/: 间隔时间未到/
      s/: completed_verified/: 已完成/
      s/: clean_skip/: 已跳过/
      s/: preflight_failed/: 预检查未通过/
      s/: failed_cleanup_verified/: 失败，已清理/
      s/: recovery_required/: 需要恢复/
      s/ \((.*)\)$/（\1）/
    }
    s/^Panel readiness status: /运行状态：/
    s/^Last runner outcome: /上次结果：/
    s/^Backend: postgres$/数据库：PostgreSQL/
    s/^Backend: sqlite$/数据库：SQLite/
    s/^Backend: (unknown)?$/数据库：未知/
    s/^Host supported: true$/当前系统：支持/
    s/^Host supported: false$/当前系统：不支持/
    s/^Enrolled: false .*$/登记：未登记/
    s/^Enrolled: true \(matches DB: (.*), matches active clients table: (.*), healthy: (.*)\)$/登记：已登记（数据库一致：\1，用户表一致：\2，状态正常：\3）/
    s/^Enrolled target: database=(.*) port=(.*) pg_repack=(.*) pgstattuple=(.*)$/登记的数据库：\1，端口 \2，pg_repack \3，pgstattuple \4/
    s/^Panel setting enabled: true \(schedule: (.*) server-local\)$/自动维护：已启用（时间 \1，服务器时区）/
    s/^Panel setting enabled: false \(schedule: (.*) server-local\)$/自动维护：未启用（时间 \1，服务器时区）/
    s/^Verified runner observation fresh: true/定时检查：正常/
    s/^Verified runner observation fresh: false/定时检查：没有近期记录/
    s/ \(last observed: (.*)\)$/（最近一次：\1）/
    s/^Last verified compaction: /上次整理：/
    s/^Recovery required: (.*) \(marker: (.*)\)$/需要恢复：\1（整理标记：\2）/
    s/（整理标记：absent）$/（整理标记：无）/
    s/（整理标记：active）$/（整理标记：使用中）/
    s/（整理标记：stale）$/（整理标记：已失效）/
    s/（整理标记：corrupt）$/（整理标记：已损坏）/
    s/（整理标记：unknown）$/（整理标记：未知）/
    s/：true/：是/g
    s/：false/：否/g
    s/^Preflight issue: /预检查未通过：/
    s/^Guidance: panel is configured for sqlite; .*$/原因：面板使用的是 SQLite，自动维护仅用于本机的 PostgreSQL/
    s/^Guidance: automatic PostgreSQL maintenance is supported only on .*$/原因：自动维护仅支持使用 systemd 的 Debian 和 Ubuntu，且不能在容器中运行/
    s/^Guidance: /原因：/
  '
}

print_systemd_status() {
  local timer_enabled="not-installed" timer_active="inactive" svc_active="inactive"
  if [[ -e "$UNIT_DIR/3x-ui-pg-maintenance.timer" ]]; then
    timer_enabled=$(systemctl is-enabled 3x-ui-pg-maintenance.timer 2>/dev/null || true)
    timer_active=$(systemctl is-active 3x-ui-pg-maintenance.timer 2>/dev/null || true)
  fi
  if [[ -e "$UNIT_DIR/3x-ui-pg-maintenance.service" ]]; then
    svc_active=$(systemctl is-active 3x-ui-pg-maintenance.service 2>/dev/null || true)
  fi
  log "Timer unit: enabled=$(unit_state "$timer_enabled") active=$(unit_state "$timer_active")" \
      "定时器：$(unit_state "$timer_enabled")，$(unit_state "$timer_active")"
  log "Runner service: active=$(unit_state "$svc_active")" "维护服务：$(unit_state "$svc_active")"
}

assert_no_active_or_unresolved_maintenance() {
  if [[ -e "$UNIT_DIR/3x-ui-pg-maintenance.service" ]]; then
    local svc_state
    svc_state=$(systemctl show --property=ActiveState --value 3x-ui-pg-maintenance.service 2>/dev/null || true)
    case "$svc_state" in
      active|activating|deactivating|reloading)
        die "PostgreSQL maintenance is currently running ($svc_state); wait for it to finish before repeating setup" \
            "PostgreSQL 维护正在运行（$(unit_state "$svc_state")），请等它结束后再设置"
        ;;
    esac
  fi
  if [[ -e "$STATE_DIR/compaction.operation" ]]; then
    die "maintenance compaction marker exists in $STATE_DIR; wait for active work or complete explicit recovery first" \
        "$STATE_DIR 中存在整理标记，请等待维护结束，或先完成恢复"
  fi
  if [[ -f "$STATE_DIR/state.json" ]] &&
     grep -Eq '"recovery_required":[[:space:]]*true|"outcome":[[:space:]]*"(recovery_required|running)"' "$STATE_DIR/state.json" 2>/dev/null; then
    die "maintenance state indicates active work or unresolved recovery; resolve explicitly before repeating setup" \
        "维护记录显示任务仍在运行或恢复未完成，请处理后再设置"
  fi
}

if [[ "$SHOW_STATUS" == true ]]; then
  [[ -x "$PANEL_BIN" ]] || die "installed panel binary $PANEL_BIN not found" "找不到面板程序 $PANEL_BIN"
  clear_inherited_pg_env
  print_panel_status
  if [[ -d /run/systemd/system ]] && command -v systemctl >/dev/null 2>&1; then
    print_systemd_status
  fi
  exit 0
fi

[[ $EUID -eq 0 ]] || die "run as root" "请使用 root 权限运行"
[[ "$STATE_DIR" == /etc/3x-ui/postgres-maintenance ]] || die "systemd setup requires the default state directory" \
    "systemd 设置只支持默认的状态目录"

command -v flock >/dev/null || die "flock is required" "需要 flock"
exec 9>/run/3x-ui-pg-maintenance-setup.lock
flock -w 5 9 || die "another maintenance setup is in progress" "另一个维护设置正在进行"

if [[ "$UNINSTALL" == true ]]; then
  [[ $(uname -s) == Linux ]] || die "only Linux Debian/Ubuntu systemd hosts are supported" \
      "仅支持使用 systemd 的 Debian/Ubuntu 系统"
  [[ ! -f /.dockerenv && ! -f /run/.containerenv ]] || die "containers are unsupported" "不支持在容器中运行"
  if [[ -f /run/systemd/container ]]; then
    container_type=$(tr -d '[:space:]' </run/systemd/container)
    case "$container_type" in
      docker|podman|lxc|lxc-libvirt|systemd-nspawn) die "containers are unsupported ($container_type)" \
          "不支持在容器中运行（${container_type}）" ;;
    esac
  fi
  if [[ -e "$UNIT_DIR/3x-ui-pg-maintenance.timer" ]]; then
    systemctl disable --now 3x-ui-pg-maintenance.timer || die "could not stop the timer; state preserved" \
        "无法停止定时器，状态已保留"
  fi
  if [[ -e "$UNIT_DIR/3x-ui-pg-maintenance.service" ]]; then
    systemctl stop 3x-ui-pg-maintenance.service || die "could not stop maintenance; state preserved" \
        "无法停止维护服务，状态已保留"
  fi
  if [[ -e "$STATE_DIR/compaction.operation" ]] ||
     grep -Eq '"recovery_required":[[:space:]]*true|"outcome":[[:space:]]*"(recovery_required|running)"' "$STATE_DIR/state.json" 2>/dev/null; then
    die "maintenance is stopped but recovery is unresolved; runner and evidence were preserved" \
        "维护已停止，但恢复未完成，维护程序和记录已保留"
  fi
  rm -f "$UNIT_DIR/3x-ui-pg-maintenance.service" "$UNIT_DIR/3x-ui-pg-maintenance.timer"
  systemctl daemon-reload
  rm -f "$RUNNER_BIN" "$STATE_DIR/publication.in_progress"
  log "PostgreSQL maintenance uninstalled. Enrollment, cooldown and recovery evidence were preserved in $STATE_DIR." \
      "PostgreSQL 维护已卸载，登记、冷却和恢复记录保留在 $STATE_DIR"
  if [[ -e "$STATE_DIR/compaction.operation" ]]; then
    log "Resolve the retained compaction marker using the host recovery procedure before reenrolling." \
        "重新登记前，请先按宿主机恢复流程处理保留的整理标记"
  fi
  exit 0
fi

check_host_platform
command -v systemctl >/dev/null || die "systemctl is required" "需要 systemctl"
command -v runuser >/dev/null || die "runuser is required" "需要 runuser"
[[ -x "$PANEL_BIN" ]] || die "installed panel binary $PANEL_BIN not found" "找不到面板程序 $PANEL_BIN"
[[ -f "$UNIT_SRC/3x-ui-pg-maintenance.service" && -f "$UNIT_SRC/3x-ui-pg-maintenance.timer" ]] ||
  die "systemd unit templates not found under $UNIT_SRC" "$UNIT_SRC 中找不到 systemd 服务模板"

# Refuse before changing packages, DB objects, or stopping the timer if maintenance is active or unresolved.
assert_no_active_or_unresolved_maintenance
clear_inherited_pg_env

SETUP_DIR=$(mktemp -d /run/3x-ui-pg-maintenance.XXXXXX)
chmod 0700 "$SETUP_DIR"
dsn_file="$SETUP_DIR/panel.dsn"
maintain_dsn_file=""
target=""
expected_enabled=false
data_dir=${XUI_PG_MAINTENANCE_DATA_DIR:-}
pg_major=0
system_id=""
pgstattuple_ready=false
acl_paths_joined=""

if [[ "$PROVISION" == true ]]; then
  [[ -z "${XUI_PG_MAINTENANCE_DSN:-}" ]] || die "unset XUI_PG_MAINTENANCE_DSN for automated provisioning" \
      "自动准备时请不要设置 XUI_PG_MAINTENANCE_DSN"
  preflight_args=(pg-maint-setup --phase=preflight --format=kv --dsn-file="$dsn_file")
  if [[ -n "$data_dir" ]]; then
    preflight_args+=(--data-dir "$data_dir")
  fi
  log "Verifying host, active PostgreSQL target, and restricted panel role..." \
      "正在检查宿主机、正在使用的 PostgreSQL 和面板的受限角色…"
  if ! preflight_kv=$("$PANEL_BIN" "${preflight_args[@]}"); then
    die "preflight failed; no host or database changes were made" "预检查未通过，宿主机和数据库均未改动"
  fi
  pgstattuple_installed=false
  pgstattuple_available=false
  while IFS='=' read -r key val; do
    case "$key" in
      target) target="$val" ;;
      setting_enabled) expected_enabled="$val" ;;
      pg_major) pg_major="$val" ;;
      data_dir) data_dir="$val" ;;
      system_identifier) system_id="$val" ;;
      pgstattuple_installed) pgstattuple_installed="$val" ;;
      pgstattuple_available) pgstattuple_available="$val" ;;
      acl_path)
        if [[ -n "$val" ]]; then
          acl_paths_joined+="${acl_paths_joined:+$'\n'}${val}"
        fi
        ;;
    esac
  done <<<"$preflight_kv"
  case "$pg_major" in 16|17|18) ;; *) die "unsupported PostgreSQL major version: $pg_major" \
      "不支持的 PostgreSQL 主版本：$pg_major" ;; esac
  [[ "$data_dir" == /* && -d "$data_dir" ]] || die "verified PostgreSQL data directory is invalid" \
      "检查得到的 PostgreSQL 数据目录无效"
  [[ "$system_id" =~ ^[0-9]+$ ]] || die "verified PostgreSQL system identifier is invalid" \
      "检查得到的 PostgreSQL 系统标识无效"
  [[ "$target" =~ ^[0-9]+:[0-9]+:[0-9]+$ ]] || die "missing verified PostgreSQL target" \
      "没有得到检查过的 PostgreSQL 目标"
  if [[ "$pgstattuple_installed" == true || "$pgstattuple_available" == true ]]; then
    pgstattuple_ready=true
  fi
else
  "$PANEL_BIN" pg-maint-setup --phase=config --dsn-file="$dsn_file"
  status_kv=$("$PANEL_BIN" pg-maint-status --format=kv)
  if grep -qx 'setting_enabled=true' <<<"$status_kv"; then
    expected_enabled=true
  fi
  [[ "$data_dir" == /* && -d "$data_dir" ]] || die "set XUI_PG_MAINTENANCE_DATA_DIR to the local cluster's data directory" \
      "请将 XUI_PG_MAINTENANCE_DATA_DIR 设为本机集群的数据目录"
  if [[ -n "${XUI_PG_MAINTENANCE_DSN:-}" ]]; then
    [[ "$XUI_PG_MAINTENANCE_DSN" != *$'\n'* && "$XUI_PG_MAINTENANCE_DSN" != *$'\r'* ]] || die "configuration must contain single-line values" \
        "配置值必须是单行"
    maintain_dsn_file="$SETUP_DIR/maintain.dsn"
    (
      umask 077
      printf '%s' "$XUI_PG_MAINTENANCE_DSN" >"$maintain_dsn_file"
    )
  fi
fi

# Run preparation, SQL provisioning, runner enrollment validation, and atomic bundle publication
# under one continuous host-first + exclusive PostgreSQL coordination lease.
apply_args=(
  pg-maint-setup
  --phase=apply
  --dsn-file="$dsn_file"
  --data-dir="$data_dir"
  --panel-bin="$PANEL_BIN"
  --runner-bin="$RUNNER_BIN"
  --unit-src="$UNIT_SRC"
  --unit-dir="$UNIT_DIR"
  --runner-user="$RUNNER_USER"
)
if [[ -n "$maintain_dsn_file" ]]; then
  apply_args+=(--maintain-dsn-file="$maintain_dsn_file")
fi
if [[ -n "$target" ]]; then
  apply_args+=(--expected-target="$target")
fi
if [[ -n "$system_id" ]]; then
  apply_args+=(--system-id="$system_id")
fi
if [[ "$pg_major" != "0" ]]; then
  apply_args+=(--pg-major="$pg_major")
fi
if [[ "$PROVISION" == true ]]; then
  log "Provisioning extensions, traversal ACLs, runner enrollment, and systemd bundle..." \
      "正在准备扩展、目录访问权限、维护程序登记和 systemd 服务…"
  apply_args+=(--provision --pgstattuple-ready="$pgstattuple_ready")
  if [[ -n "$acl_paths_joined" ]]; then
    apply_args+=(--acl-paths="$acl_paths_joined")
  fi
else
  log "Validating manual enrollment and installing systemd bundle..." "正在检查手动登记并安装 systemd 服务…"
fi

"$PANEL_BIN" "${apply_args[@]}" || die "maintenance setup failed" "维护设置失败"

if [[ "$ENABLE_TIMER" == true ]]; then
  systemctl enable --now 3x-ui-pg-maintenance.timer
  if [[ "$ENABLE_SETTING" != true ]]; then
    log "Enabled 3x-ui-pg-maintenance.timer; activation still requires the panel setting." \
        "已启用 3x-ui-pg-maintenance.timer，还需要在面板设置中启用自动维护"
  fi
else
  if [[ "$ENABLE_SETTING" == true ]]; then
    if ! systemctl is-active --quiet 3x-ui-pg-maintenance.timer; then
      die "--enable-setting requires an active 3x-ui-pg-maintenance.timer (pass --enable-timer)" \
          "--enable-setting 需要 3x-ui-pg-maintenance.timer 正在运行（可加上 --enable-timer）"
    fi
  else
    log "Installed runner and enrollment; timer is not enabled. Run systemctl enable --now 3x-ui-pg-maintenance.timer." \
        "维护程序已安装并登记，定时器未启用。请运行 systemctl enable --now 3x-ui-pg-maintenance.timer"
  fi
fi

if [[ "$ENABLE_SETTING" == true ]]; then
  systemctl is-enabled --quiet 3x-ui-pg-maintenance.timer || die "3x-ui-pg-maintenance.timer is not enabled" \
      "3x-ui-pg-maintenance.timer 未启用"
  systemctl is-active --quiet 3x-ui-pg-maintenance.timer || die "3x-ui-pg-maintenance.timer is not active" \
      "3x-ui-pg-maintenance.timer 未运行"

  log "Waiting for a verified sandbox readiness observation from the systemd timer..." \
      "正在等待 systemd 定时器确认维护程序可以正常运行…"
  deadline=$((SECONDS + 80))
  while true; do
    status_kv=$("$PANEL_BIN" pg-maint-status --format=kv)
    if grep -qx 'recovery_required=true' <<<"$status_kv"; then
      die "runner requires recovery; inspect the journal before enabling maintenance" \
          "维护程序需要恢复，请先查看日志，再启用维护"
    fi
    if grep -qx 'enrolled_matches_panel=true' <<<"$status_kv" &&
       grep -qx 'runner_observed_fresh=true' <<<"$status_kv"; then
      break
    fi
    if grep -qx 'last_outcome=preflight_failed' <<<"$status_kv" &&
       grep -Eq '^last_observed_utc=[1-9][0-9]{3}-' <<<"$status_kv"; then
      fail_reason=$(awk -F= '$1 == "last_reason" {print $2; exit}' <<<"$status_kv")
      die "runner sandbox readiness verification failed (${fail_reason:-preflight_failed}); inspect journalctl -u 3x-ui-pg-maintenance.service" \
          "维护程序未通过运行检查（${fail_reason:-preflight_failed}），请查看 journalctl -u 3x-ui-pg-maintenance.service"
    fi
    ((SECONDS < deadline)) || die "timer has not recorded a healthy sandbox observation for this enrollment" \
        "定时器没有记录到本次登记的正常运行结果"
    sleep 2
  done

  log "Enabling automatic PostgreSQL maintenance setting (preserving schedule)..." \
      "正在启用 PostgreSQL 自动维护（保留原有时间）…"
  "$PANEL_BIN" pg-maint-setup --phase=enable --dsn-file="$dsn_file" \
    --expected-target="$target" --expected-enabled="$expected_enabled" ||
    die "failed to enable postgresAutoMaintenanceEnabled" "无法启用 postgresAutoMaintenanceEnabled"

  log ""
  print_panel_status
  print_systemd_status
  log "Automatic PostgreSQL maintenance setup is complete." "PostgreSQL 自动维护已设置完成"
  exit 0
fi

log "Enrollment complete. Enable automatic maintenance in Panel Settings only after reviewing the documented procedure." \
    "登记完成。请先阅读说明文档，再在面板设置中启用自动维护"
