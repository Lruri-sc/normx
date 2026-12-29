#!/bin/bash

red='\033[0;31m'
green='\033[0;32m'
blue='\033[0;34m'
yellow='\033[0;33m'
plain='\033[0m'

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

xui_folder="${XUI_MAIN_FOLDER:=/usr/local/x-ui}"
xui_service="${XUI_SERVICE:=/etc/systemd/system}"

# Don't edit this config
b_source="${BASH_SOURCE[0]}"
while [ -h "$b_source" ]; do
    b_dir="$(cd -P "$(dirname "$b_source")" > /dev/null 2>&1 && pwd || pwd -P)"
    b_source="$(readlink "$b_source")"
    [[ $b_source != /* ]] && b_source="$b_dir/$b_source"
done
cur_dir="$(cd -P "$(dirname "$b_source")" > /dev/null 2>&1 && pwd || pwd -P)"
script_name=$(basename "$0")

# Check command exist function
_command_exists() {
    type "$1" &> /dev/null
}

# Fail, log and exit script function
_fail() {
    msg "${red}$1${plain}" "${red}${2-$1}${plain}"
    exit 2
}

# Records this run's outcome for the panel's web updater to poll, since it
# launches this script detached and has no other way to learn whether it
# finished. Written to a fixed path outside XUI_MAIN_FOLDER so it survives
# the update regardless of what happens to that folder. The EXIT trap below
# covers every exit path in this file, including the bare `exit 1`/`exit 2`
# calls that don't go through _fail.
xui_update_run_id="${XUI_UPDATE_RUN_ID:-0}"
[[ "${xui_update_run_id}" =~ ^[0-9]+$ ]] || xui_update_run_id="0"
xui_update_status_file="${XUI_UPDATE_STATUS_FILE:-/etc/x-ui/update-status.json}"
stage_dir=""
xui_rc_temp=""
xui_script_temp=""

_write_update_status() {
    local state="$1"
    local exit_code="$2"
    local status_dir
    status_dir="$(dirname "${xui_update_status_file}")"
    mkdir -p "${status_dir}" > /dev/null 2>&1
    local tmp_file="${xui_update_status_file}.tmp.$$"
    printf '{"runId":"%s","state":"%s","exitCode":%s,"finishedAt":%s}\n' \
        "${xui_update_run_id}" "${state}" "${exit_code}" "$(date +%s)" > "${tmp_file}" 2> /dev/null
    mv -f "${tmp_file}" "${xui_update_status_file}" > /dev/null 2>&1
}

_report_update_exit() {
    local code=$?
    [[ -z "${stage_dir:-}" ]] || rm -rf -- "${stage_dir}"
    [[ -z "${xui_rc_temp:-}" ]] || rm -f -- "${xui_rc_temp}"
    [[ -z "${xui_script_temp:-}" ]] || rm -f -- "${xui_script_temp}"
    if [[ "${code}" -eq 0 ]]; then
        _write_update_status "success" "0"
    else
        _write_update_status "failed" "${code}"
    fi
}
trap _report_update_exit EXIT
trap 'exit 143' TERM
trap 'exit 130' INT

# check root
[[ $EUID -ne 0 ]] && _fail "FATAL ERROR: Please run this script with root privilege." "请使用 root 权限运行此脚本"

# The panel's own update button runs this without a terminal, where nobody can answer.
if [[ "${XUI_NONINTERACTIVE:-0}" == 1 || ! -t 0 ]]; then
    settle_language 1
else
    settle_language 0
fi

if _command_exists curl; then
    curl_bin=$(which curl)
else
    _fail "ERROR: Command 'curl' not found." "错误：找不到 curl 命令"
fi
# Check OS and set release variable
if [[ -f /etc/os-release ]]; then
    source /etc/os-release
    release=$ID
elif [[ -f /usr/lib/os-release ]]; then
    source /usr/lib/os-release
    release=$ID
else
    _fail "Failed to check the system OS, please contact the author!" "无法识别当前操作系统"
fi
msg "The OS release is: $release" "系统：$release"

arch() {
    case "$(uname -m)" in
        x86_64 | x64 | amd64) echo 'amd64' ;;
        i*86 | x86) echo '386' ;;
        armv8* | armv8 | arm64 | aarch64) echo 'arm64' ;;
        armv7* | armv7 | arm) echo 'armv7' ;;
        armv6* | armv6) echo 'armv6' ;;
        armv5* | armv5) echo 'armv5' ;;
        s390x) echo 's390x' ;;
        *) msg "${red}Unsupported CPU architecture!${plain}" \
            "${red}不支持的 CPU 架构${plain}" && rm -f "${cur_dir}/${script_name}" > /dev/null 2>&1 && exit 2 ;;
    esac
}

msg "Arch: $(arch)" "架构：$(arch)"

gen_random_string() {
    local length="$1"
    openssl rand -base64 $((length * 2)) \
        | tr -dc 'a-zA-Z0-9' \
        | head -c "$length"
}

xui_env_file_path() {
    case "${release}" in
        ubuntu | debian | armbian)
            echo "/etc/default/x-ui"
            ;;
        arch | manjaro | parch | alpine)
            echo "/etc/conf.d/x-ui"
            ;;
        *)
            echo "/etc/sysconfig/x-ui"
            ;;
    esac
}

load_xui_env() {
    local env_file
    env_file="$(xui_env_file_path)"
    if [[ -r "$env_file" ]]; then
        set -a
        # shellcheck disable=SC1090
        source "$env_file"
        set +a
    fi
}

# Resolve the existing parent and reject relative paths and the filesystem root.
normalize_xui_folder() {
    local folder="$1" parent name resolved
    while [[ "$folder" == */ && "$folder" != "/" ]]; do folder="${folder%/}"; done
    [[ "$folder" == /* && "$folder" != "/" ]] || return 1
    name="${folder##*/}"
    [[ "$name" != "." && "$name" != ".." ]] || return 1
    parent="${folder%/*}"
    parent="$(cd -- "${parent:-/}" && pwd -P)" || return 1
    folder="${parent%/}/${name}"
    if [[ -d "$folder" ]]; then
        resolved="$(cd -- "$folder" && pwd -P)" || return 1
        [[ "$resolved" != "/" ]] || return 1
    fi
    printf '%s\n' "$folder"
}

is_nonempty_regular_file() {
    [[ ! -L "$1" && -f "$1" && -s "$1" ]]
}

prepare_update_environment() {
    load_xui_env
    xui_folder="$(normalize_xui_folder "${XUI_MAIN_FOLDER-$xui_folder}")" || _fail "ERROR: Invalid XUI_MAIN_FOLDER." \
        "错误：XUI_MAIN_FOLDER 无效"
    # GitHub downloads use the panel egress bridge; IP lookups use plain curl.
    curl_cmd=("${curl_bin}")
    [[ -z "${XUI_UPDATE_PROXY:-}" ]] || curl_cmd+=(--proxy "${XUI_UPDATE_PROXY}")
}

install_base() {
    msg "${green}Updating and install dependency packages...${plain}" "${green}正在更新并安装依赖的软件包…${plain}"
    case "${release}" in
        ubuntu | debian | armbian)
            apt-get update > /dev/null 2>&1 && apt-get install -y -q curl tar tzdata socat openssl > /dev/null 2>&1 &&
                apt-get install -y -q --no-install-recommends cron > /dev/null 2>&1
            ;;
        fedora | amzn | virtuozzo | rhel | almalinux | rocky | ol)
            dnf makecache -y > /dev/null 2>&1 && dnf install -y -q cronie curl tar tzdata socat openssl > /dev/null 2>&1
            ;;
        centos)
            if [[ "${VERSION_ID}" =~ ^7 ]]; then
                yum makecache -y > /dev/null 2>&1 && yum install -y -q cronie curl tar tzdata socat openssl > /dev/null 2>&1
            else
                dnf makecache -y > /dev/null 2>&1 && dnf install -y -q cronie curl tar tzdata socat openssl > /dev/null 2>&1
            fi
            ;;
        arch | manjaro | parch)
            pacman -Sy --noconfirm cronie curl tar tzdata socat openssl > /dev/null 2>&1
            ;;
        opensuse-tumbleweed | opensuse-leap)
            zypper refresh > /dev/null 2>&1 && zypper -q install -y cron curl tar timezone socat openssl > /dev/null 2>&1
            ;;
        alpine)
            apk update > /dev/null 2>&1 && apk add dcron curl tar tzdata socat openssl > /dev/null 2>&1
            ;;
        *)
            apt-get update > /dev/null 2>&1 && apt install -y -q cron curl tar tzdata socat openssl > /dev/null 2>&1
            ;;
    esac
}

config_after_update() {
    local panel_needs_restart=0

    msg "${yellow}Normx settings:${plain}" "${yellow}Normx 设置：${plain}"
    panel_cli setting -show

    # Properly detect empty cert by checking if cert: line exists and has content after it
    local existing_cert=$(${xui_folder}/x-ui setting -getCert 2> /dev/null | grep 'cert:' | awk -F': ' '{print $2}' | tr -d '[:space:]')
    local settings existing_webBasePath
    if ! settings=$(panel_raw setting -show) ||
        ! existing_webBasePath=$(printf '%s\n' "$settings" | awk '
            /^get .* failed, error info:/ { failed = 1 }
            /^hasDefaultCredential: (true|false)$/ { credentials++ }
            /^port: [0-9]+$/ { ports++ }
            /^webBasePath:/ { paths++; sub(/^webBasePath: ?/, ""); path = $0 }
            END {
                if (failed || credentials != 1 || ports != 1 || paths != 1 || (path != "" && path !~ /^\//)) exit 1
                print path
            }'); then
        msg "${red}Unable to read webBasePath; leaving existing settings unchanged.${plain}" \
            "${red}无法读取面板路径，现有设置保持不变${plain}" >&2
        return 1
    fi
    existing_webBasePath=${existing_webBasePath#/}
    local existing_port=$(printf '%s\n' "$settings" | awk '/^port: / {print $2}')

    # Get server IP
    local URL_lists=(
        "https://api4.ipify.org"
        "https://ipv4.icanhazip.com"
        "https://v4.api.ipinfo.io/ip"
        "https://ipv4.myexternalip.com/raw"
        "https://4.ident.me"
        "https://check-host.net/ip"
    )
    local server_ip=""
    for ip_address in "${URL_lists[@]}"; do
        local response=$(curl -s -w "\n%{http_code}" --max-time 3 "${ip_address}" 2> /dev/null)
        local http_code=$(echo "$response" | tail -n1)
        local ip_result=$(echo "$response" | sed '$d' | tr -d '[:space:]"')
        if [[ "${http_code}" == "200" && "${ip_result}" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
            server_ip="${ip_result}"
            break
        fi
    done

    # Only used to print the access URL; never prompt, the web updater has no TTY.
    if [[ -z "$server_ip" ]]; then
        server_ip=$(hostname -I 2> /dev/null | awk '{print $1}')
        server_ip="${server_ip:-<server-ip>}"
    fi

    # Only an unset or default root path needs initialization.
    if [[ -z "$existing_webBasePath" ]]; then
        msg "${yellow}WebBasePath is missing or set to root. Generating a new one...${plain}" \
            "${yellow}面板路径缺失或为根路径，正在生成新的路径…${plain}"
        local config_webBasePath=$(gen_random_string 18)
        panel_cli setting -webBasePath "${config_webBasePath}"
        existing_webBasePath="${config_webBasePath}"
        panel_needs_restart=1
        msg "${green}New WebBasePath: ${config_webBasePath}${plain}" \
            "${green}新的面板路径：${config_webBasePath}${plain}"
    fi

    # An update only updates the panel: TLS stays exactly as configured. Set it up
    # explicitly from the x-ui menu (SSL Certificate Management).
    local access_scheme="http" access_host="${server_ip}"
    if [[ -n "$existing_cert" ]]; then
        access_scheme="https"
        access_host=$(basename "$(dirname "$existing_cert")")
    fi
    echo ""
    echo -e "${green}═══════════════════════════════════════════${plain}"
    msg "${green}     Panel Access Information              ${plain}" "${green}     面板访问信息${plain}"
    echo -e "${green}═══════════════════════════════════════════${plain}"
    msg "${green}Access URL: ${access_scheme}://${access_host}:${existing_port}/${existing_webBasePath}${plain}" \
        "${green}访问地址：${access_scheme}://${access_host}:${existing_port}/${existing_webBasePath}${plain}"
    echo -e "${green}═══════════════════════════════════════════${plain}"
    if [[ -z "$existing_cert" ]]; then
        msg "${yellow}No SSL certificate is configured; the panel is served over HTTP.${plain}" \
            "${yellow}未配置 SSL 证书，面板使用 HTTP${plain}"
        msg "${yellow}Run 'normx' and choose SSL Certificate Management to set one up.${plain}" \
            "${yellow}可运行 normx，选择“SSL 证书管理”进行配置${plain}"
    fi

    if [[ "$panel_needs_restart" -eq 1 ]]; then
        msg "${yellow}Restarting panel to apply the new web base path...${plain}" \
            "${yellow}正在重启面板，使新的路径生效…${plain}"
        systemctl restart x-ui 2> /dev/null || rc-service x-ui restart 2> /dev/null
    fi
}

# Delegate only to releases that can honor and persist the administrator's choice.
setup_fail2ban() {
    if [[ ! -x /usr/bin/x-ui ]] || ! grep -Fq 'setup_fail2ban_for_lifecycle()' /usr/bin/x-ui; then
        msg "${yellow}This release does not support the persistent IP Limit setup policy. Skipping automatic setup.${plain}" \
            "${yellow}该版本不支持保存 IP 限制的设置，已跳过自动设置${plain}"
        return 0
    fi
    if ! /usr/bin/x-ui setup-fail2ban update; then
        msg "${yellow}Fail2ban setup did not finish. Use the IP Limit menu to check its configuration.${plain}" \
            "${yellow}Fail2ban 设置未完成，请在 IP 限制管理菜单中检查配置${plain}"
    fi
    return 0
}

# The hardened unit makes /usr, /boot, /efi and /etc read-only. The panel's own
# updater is expected to escape that sandbox by running this script through a
# transient systemd-run unit; when systemd-run is unavailable it starts this
# script as a plain child instead, and that child inherits the sandbox and then
# cannot write anything this update needs. Say so once, up front, instead of
# dying partway through with "Failed to download x-ui".
require_writable_update_paths() {
    local dir probe parent_dir
    parent_dir="$(dirname "${xui_folder}")"
    for dir in "$parent_dir" "/usr/bin"; do
        [[ -n "$dir" && -d "$dir" ]] || continue
        probe="${dir}/.x-ui-write-test.$$"
        # A real write test rather than [[ -w ]]: this runs as root, where a
        # permission bit means little and the test only reflects the file mode
        # and the mount flags, not an immutable attribute or a full filesystem.
        if ! : > "$probe" 2> /dev/null; then
            _fail "ERROR: ${dir} is not writable for this process (read-only mount, attribute or full filesystem). The panel's fallback updater cannot run inside the hardened systemd sandbox; update from the panel UI (which uses systemd-run) or run 'normx update' in a shell." \
                "错误：当前进程无法写入 ${dir}（只读挂载、文件属性限制或磁盘已满）。面板的备用更新程序不能在 systemd 的安全限制内运行，请在面板中更新（使用 systemd-run），或在终端中运行 normx update"
        fi
        rm -f "$probe"
    done
}

# Runs before any package or file changes, and again before stopping/replacing
# live files. Explicit Docker images are always refused even with a stale unit;
# init-bearing containers with a real unit remain supported unless XUI_IN_DOCKER=true.
require_service_unit() {
    if [[ "${XUI_IN_DOCKER:-}" == "true" ]]; then
        _fail "ERROR: This panel runs from a container image and cannot be updated in place. Update the image and recreate the container on the host with 'docker compose pull && docker compose up -d', or 'git pull && docker compose up -d --build' if you build it from the repository." \
            "错误：面板运行在容器镜像中，无法直接更新。请在宿主机上运行 docker compose pull && docker compose up -d，更新镜像并重新创建容器；如果镜像由仓库自行构建，请运行 git pull && docker compose up -d --build"
    fi
    local unit="${xui_service}/x-ui.service"
    [[ $release == "alpine" ]] && unit="/etc/init.d/x-ui"
    [[ -f "${unit}" ]] && return 0
    if [[ -f /.dockerenv || -f /run/.containerenv ]]; then
        _fail "ERROR: This panel runs from a container image and cannot be updated in place. Update the image and recreate the container on the host with 'docker compose pull && docker compose up -d', or 'git pull && docker compose up -d --build' if you build it from the repository." \
            "错误：面板运行在容器镜像中，无法直接更新。请在宿主机上运行 docker compose pull && docker compose up -d，更新镜像并重新创建容器；如果镜像由仓库自行构建，请运行 git pull && docker compose up -d --build"
    fi
    _fail "ERROR: x-ui service unit not installed." "错误：没有安装 x-ui 服务"
}

# Major version of the local systemd, 0 when it cannot be determined. The
# SystemCallFilter=@system-service group only exists from systemd 239 on (other
# @-named groups exist since 231); on older versions an unknown group is not
# ignored safely, the filter stays in force and leaves a whitelist the panel
# cannot run under.
_xui_systemd_major_version() {
    local version=""
    if command -v systemctl > /dev/null 2>&1; then
        version="$(systemctl --version 2>/dev/null | awk 'NR == 1 {print $2}')"
    fi
    if [[ ! "$version" =~ ^[0-9]+$ ]]; then
        echo 0
        return 0
    fi
    echo "$version"
}

# The shipped units list hardening that older systemd does not know: the
# directive is logged and ignored at load time rather than rejected, so the
# panel still starts, only without that protection. Each entry is the systemd
# release that introduced the directive (systemd.exec(5)); everything else in
# the unit predates the oldest systemd install.sh supports (CentOS 7 has 219).
# SystemCallFilter= is listed because the drop-in only writes it from 239 on.
_xui_warn_unsupported_hardening() {
    local version entry missing=""
    version="$(_xui_systemd_major_version)"
    [[ "$version" -gt 0 ]] || return 0
    for entry in RestrictRealtime:231 ReadWritePaths:231 ProtectKernelTunables:232 \
        ProtectKernelModules:232 RestrictNamespaces:233 LockPersonality:235 \
        SystemCallFilter:239 ProtectHostname:242 RestrictSUIDSGID:242 \
        ProtectKernelLogs:244 ProtectClock:245; do
        if [[ "$version" -lt "${entry##*:}" ]]; then
            missing="${missing:+$missing, }${entry%%:*} (${entry##*:})"
        fi
    done
    [[ -n "$missing" ]] || return 0
    msg "${yellow}Note: systemd ${version} ignores part of the hardening in x-ui.service; the panel still starts.${plain}" \
        "${yellow}注意：systemd ${version} 会忽略 x-ui.service 中的部分安全限制，面板仍可启动${plain}"
    msg "      Not applied, needs a newer systemd: ${missing}." "      未生效（需要更新的 systemd）：${missing}"
    if [[ "$version" -lt 231 ]]; then
        msg "      The panel's folders stay writable through ReadWriteDirectories=, the alias this script installs." \
            "      面板的目录通过此脚本设置的别名 ReadWriteDirectories= 保持可写"
    fi
    msg "      The rest of the hardening is in force. Upgrade systemd to apply the above." \
        "      其余安全限制已生效，升级 systemd 可启用上述限制"
    return 0
}

# ProtectSystem=full makes /usr, /boot, /efi and /etc read-only. ProtectSystem=
# strict would make the whole hierarchy read-only (only the kernel API
# filesystems stay as they are), and that would break the panel's own use of
# /tmp. The panel's stores are configurable (XUI_DB_FOLDER, XUI_LOG_FOLDER,
# XUI_BIN_FOLDER), and XUI_MAIN_FOLDER is the folder install.sh/update.sh place
# the files in -- the unit's WorkingDirectory on a stock install, and what a
# relative XUI_BIN_FOLDER is resolved against. So a hard-coded list in the unit
# either misses a relocated store -- the panel then cannot write its own SQLite
# database and sits in a Restart=on-failure loop -- or forces the operator to
# edit a file that every install/update overwrites from the release tarball.
# install.sh and update.sh therefore regenerate the drop-in from the folders
# actually in use, and the unit's own ReadWritePaths only carry the
# plain-install defaults. A relocated store means re-running install or update:
# the drop-in is only written here.
_xui_service_write_paths_dropin() {
    # $1 is the env file to resolve the XUI_* folders from; callers pass nothing
    # and get the OS-specific path the unit itself uses.
    local env_file="${1:-}"
    local dropin_dir dropin temp_file
    local db_folder log_folder bin_folder main_folder
    local path line="" whitespace_paths="" seen_paths="" escaped_path

    if [[ -z "$env_file" ]]; then
        env_file="$(xui_env_file_path)"
    fi
    if [[ -r "$env_file" ]]; then
        set -a
        # shellcheck disable=SC1090
        source "$env_file"
        set +a
    fi

    # XUI_* wins over the script's own default: the unit hands that same env
    # file to the panel through EnvironmentFile=, so these are the folders it
    # will actually use.
    main_folder="${XUI_MAIN_FOLDER:-${xui_folder}}"
    db_folder="${XUI_DB_FOLDER:-/etc/x-ui}"
    log_folder="${XUI_LOG_FOLDER:-/var/log/x-ui}"
    # An empty XUI_BIN_FOLDER resolves to "bin" relative to the panel's working
    # directory, which the unit sets to the main folder.
    bin_folder="${XUI_BIN_FOLDER:-bin}"
    if [[ "$bin_folder" != /* ]]; then
        bin_folder="${main_folder%/}/${bin_folder#./}"
    fi

    for path in "$db_folder" "$log_folder" "$bin_folder" "$main_folder"; do
        [[ "$path" == /* ]] || continue
        # ReadWritePaths= is a whitespace-separated list, and a folder whose
        # name contains whitespace cannot be written into it without relying on
        # quoting. A wrong entry makes systemd reject the whole drop-in and the
        # panel would not start, so leave such a folder out and say so instead.
        if [[ "$path" != "${path//[[:space:]]/}" ]]; then
            whitespace_paths="${whitespace_paths:+$whitespace_paths }$path"
            continue
        fi
        case " $seen_paths " in
            *" $path "*) continue ;;
        esac
        seen_paths="${seen_paths}${seen_paths:+ }$path"
        # systemd expands %-specifiers in unit files, so a folder name carrying
        # a literal % has to be written as %%, or the entry stops naming the
        # folder systemd is meant to keep writable.
        escaped_path="${path//%/%%}"
        line="${line} -${escaped_path}"
    done
    if [[ -n "$whitespace_paths" ]]; then
        msg "Warning: these folders contain whitespace and were left out of" \
            "警告：以下目录的名称包含空格，未写入" >&2
        msg "         10-xui-sandbox.conf: $whitespace_paths" "      10-xui-sandbox.conf：$whitespace_paths" >&2
        msg "         The panel cannot write to them under the unit's sandbox." \
            "      在服务的安全限制下，面板无法写入这些目录" >&2
    fi
    line="${line# }"
    [[ -n "$line" ]] || return 1

    dropin_dir="${xui_service}/x-ui.service.d"
    dropin="${dropin_dir}/10-xui-sandbox.conf"
    temp_file="${dropin}.tmp.$$"

    mkdir -p "$dropin_dir" || return 1
    cat > "$temp_file" << EOF
# Regenerated by install.sh/update.sh on every install and update: edits here
# are lost, and the list only reflects the XUI_* variables read from
# ${env_file} at that moment. Re-run install/update after moving a store.
# It lists the folders the panel writes to. Put local additions in their own
# drop-in, for example 20-x-ui-local.conf, which nothing here touches.
[Service]
ReadWritePaths=${line}
ReadWriteDirectories=${line}
EOF
    if [[ "$(_xui_systemd_major_version)" -ge 239 ]]; then
        cat >> "$temp_file" << 'EOF'
# @system-service needs systemd >= 239; on older versions the unknown group
# would leave the panel with a filter it cannot start under (x-ui.service.*).
SystemCallFilter=@system-service
SystemCallErrorNumber=EPERM
EOF
    fi
    if [[ ! -s "$temp_file" ]]; then
        rm -f "$temp_file"
        return 1
    fi
    chmod 644 "$temp_file"
    mv -f "$temp_file" "$dropin" || { rm -f "$temp_file"; return 1; }
    if command -v systemctl > /dev/null 2>&1; then
        systemctl daemon-reload > /dev/null 2>&1 || true
    fi
    return 0
}

# Lands a systemd unit file at ${xui_service}/x-ui.service via a temp file +
# atomic mv, so a failed cp/curl or an interrupted mv never leaves a
# truncated unit file at the live path -- systemd would then fail to parse
# it on the next daemon-reload/start. Same pattern already used for
# /usr/bin/x-ui elsewhere in this script. source_is_url picks cp (from a
# file already extracted from the release tarball) vs curl (GitHub fallback).
_install_xui_service_unit() {
    local source="$1"
    local source_is_url="$2"
    local dest="${xui_service}/x-ui.service"
    local temp_file="${dest}.tmp.$$"

    rm -f "$temp_file"
    if [[ "$source_is_url" == "true" ]]; then
        "${curl_cmd[@]}" -fLRo "$temp_file" "$source" > /dev/null 2>&1
    else
        cp -f "$source" "$temp_file" > /dev/null 2>&1
    fi
    if [[ $? -ne 0 ]]; then
        rm -f "$temp_file"
        return 1
    fi
    if [[ ! -s "$temp_file" ]]; then
        rm -f "$temp_file"
        return 1
    fi
    mv -f "$temp_file" "$dest"
    if [[ $? -ne 0 ]]; then
        rm -f "$temp_file"
        return 1
    fi
    if ! _xui_service_write_paths_dropin; then
        msg "${yellow}Warning: could not refresh ${xui_service}/x-ui.service.d/10-xui-sandbox.conf.${plain}" \
            "${yellow}警告：无法刷新 ${xui_service}/x-ui.service.d/10-xui-sandbox.conf${plain}"
        msg "${yellow}If XUI_DB_FOLDER or XUI_LOG_FOLDER points outside /etc/x-ui and /var/log/x-ui, the panel may not be able to write to it under ProtectSystem=full.${plain}" \
            "${yellow}如果 XUI_DB_FOLDER 或 XUI_LOG_FOLDER 指向 /etc/x-ui 和 /var/log/x-ui 以外的位置，面板可能因 ProtectSystem=full 而无法写入${plain}"
    fi
    _xui_warn_unsupported_hardening
    return 0
}

# Older tags predate some of these files (x-ui.rc arrived in v2.8.4). Serving
# main's copy against an old binary is the mismatch this pinning exists to
# prevent, so probe before the old install is removed and refuse the tag.
require_repo_files() {
    local ref="$1" name status
    shift
    [[ "${ref}" == "main" ]] && return 0
    for name in "$@"; do
        status=$("${curl_cmd[@]}" -sIL --retry 3 --connect-timeout 15 -o /dev/null -w '%{http_code}' "https://raw.githubusercontent.com/Lruri-sc/normx/${ref}/${name}")
        if [[ "${status}" != "200" ]]; then
            _fail "ERROR: ${name} is not available for ${ref} (HTTP ${status}). Update to a release that ships it, or to 'dev-latest'. The current installation is untouched." \
                "错误：${ref} 中没有 ${name}（HTTP ${status}）。请更新到包含该文件的版本，或 dev-latest。现有安装未受影响"
        fi
    done
}

# Legacy pinned releases may genuinely lack a checksum. Bound the numeric
# components before bash arithmetic to avoid accepting overflowing tags.
is_legacy_checksum_tag() {
    [[ "$1" =~ ^v?([0-9]{1,6})\.([0-9]{1,6})(\.[0-9]{1,6})?([.-][0-9A-Za-z.-]+)?$ ]] &&
        (( 10#${BASH_REMATCH[1]} < 3 || (10#${BASH_REMATCH[1]} == 3 && 10#${BASH_REMATCH[2]} < 8) ))
}

verify_release_checksum() {
    local url="$1" file="$2" tag="${3:-}" sums="$2.sha256" code expected actual curl_rc=0
    rm -f "${sums}"
    code=$("${curl_cmd[@]}" -sL --retry 3 --retry-delay 3 --connect-timeout 15 --max-time 60 -o "${sums}" -w '%{http_code}' "${url}.sha256") || curl_rc=$?
    if [[ "${code}" == "200" ]] && { [[ "$curl_rc" -eq 0 ]] || [[ -s "${sums}" ]]; }; then
        expected=$(awk 'NR == 1 {print $1}' "${sums}")
        actual=$(sha256sum "${file}" | awk '{print $1}')
        if [[ ! "${expected}" =~ ^[0-9a-f]{64}$ || "${expected}" != "${actual}" ]]; then
            rm -f "${sums}" "${file}"
            msg "${red}Checksum mismatch for $(basename "${file}"): expected ${expected:-<none>}, got ${actual}${plain}" \
                "${red}$(basename "${file}") 的校验值不一致：应为 ${expected:-<无>}，实际为 ${actual}${plain}"
            return 1
        fi
        if [[ "$curl_rc" -eq 0 ]]; then
            rm -f "${sums}"
            msg "${green}Checksum verified: ${actual}${plain}" "${green}校验通过：${actual}${plain}"
            return 0
        fi
    fi
    rm -f "${sums}"
    if [[ "$curl_rc" -eq 0 && "${code}" == "404" ]] && is_legacy_checksum_tag "${tag}"; then
        msg "${yellow}No checksum published for legacy release ${tag} (pre-v3.8.0), skipping verification${plain}" \
            "${yellow}旧版本 ${tag}（v3.8.0 之前）没有发布校验值，已跳过校验${plain}"
        return 0
    fi
    if [[ "${XUI_ALLOW_UNVERIFIED_UPDATE:-}" == "true" ]]; then
        msg "${yellow}Could not verify checksum for $(basename "${file}") (HTTP ${code}, curl exit ${curl_rc}); proceeding because XUI_ALLOW_UNVERIFIED_UPDATE=true${plain}" \
            "${yellow}无法校验 $(basename "${file}")（HTTP ${code}，curl 退出码 ${curl_rc}），因 XUI_ALLOW_UNVERIFIED_UPDATE=true 继续${plain}"
        return 0
    fi
    rm -f "${file}"
    msg "${red}Failed to verify checksum for $(basename "${file}") (HTTP ${code}, curl exit ${curl_rc}). Set XUI_ALLOW_UNVERIFIED_UPDATE=true to override.${plain}" \
        "${red}无法校验 $(basename "${file}")（HTTP ${code}，curl 退出码 ${curl_rc}）。设置 XUI_ALLOW_UNVERIFIED_UPDATE=true 可跳过校验${plain}"
    return 1
}

show_usage() {
    msg "┌────────────────────────────────────────────────────────┐
│  ${blue}Normx control menu usages (subcommands):${plain}              │
│                                                        │
│  ${blue}normx${plain}              - Admin Management Script          │
│  ${blue}normx start${plain}        - Start                            │
│  ${blue}normx stop${plain}         - Stop                             │
│  ${blue}normx restart${plain}      - Restart                          │
│  ${blue}normx status${plain}       - Current Status                   │
│  ${blue}normx settings${plain}     - Current Settings                 │
│  ${blue}normx enable${plain}       - Enable Autostart on OS Startup   │
│  ${blue}normx disable${plain}      - Disable Autostart on OS Startup  │
│  ${blue}normx log${plain}          - Check logs                       │
│  ${blue}normx banlog${plain}       - Check Fail2ban ban logs          │
│  ${blue}normx update${plain}       - Update                           │
│  ${blue}normx lang${plain}         - 语言 / Language                  │
│  ${blue}normx legacy${plain}       - Legacy version                   │
│  ${blue}normx install${plain}      - Install                          │
│  ${blue}normx uninstall${plain}    - Uninstall                        │
└────────────────────────────────────────────────────────┘" "┌────────────────────────────────────────────────────────┐
│  ${blue}Normx 命令：${plain}                                          │
│                                                        │
│  ${blue}normx${plain}              - 管理菜单                         │
│  ${blue}normx start${plain}        - 启动                             │
│  ${blue}normx stop${plain}         - 停止                             │
│  ${blue}normx restart${plain}      - 重启                             │
│  ${blue}normx status${plain}       - 当前状态                         │
│  ${blue}normx settings${plain}     - 当前设置                         │
│  ${blue}normx enable${plain}       - 启用开机自启                     │
│  ${blue}normx disable${plain}      - 停用开机自启                     │
│  ${blue}normx log${plain}          - 查看日志                         │
│  ${blue}normx banlog${plain}       - 查看 Fail2ban 封禁日志           │
│  ${blue}normx update${plain}       - 更新                             │
│  ${blue}normx lang${plain}         - 语言 / Language                  │
│  ${blue}normx legacy${plain}       - 安装指定版本                     │
│  ${blue}normx install${plain}      - 安装                             │
│  ${blue}normx uninstall${plain}    - 卸载                             │
└────────────────────────────────────────────────────────┘"
}

update_x-ui() {
    local parent_dir
    parent_dir="$(dirname "${xui_folder}")"
    cd "${parent_dir}" || _fail "ERROR: Cannot enter parent directory ${parent_dir}" \
        "错误：无法进入上级目录 ${parent_dir}"

    if [ -f "${xui_folder}/x-ui" ]; then
        current_xui_version=$("${xui_folder}/x-ui" -v)
        msg "${green}Current Normx version: ${current_xui_version}${plain}" \
            "${green}当前版本：${current_xui_version}${plain}"
    else
        _fail "ERROR: Current Normx version: unknown" "错误：无法读取当前版本"
    fi

    msg "${green}Downloading new Normx version...${plain}" "${green}正在下载新版本…${plain}"

    # XUI_UPDATE_TAG lets the panel target a specific release tag (e.g. the
    # rolling dev-latest pre-release). Empty keeps the default latest-stable flow.
    local requested_tag="latest"
    if [[ -n "${XUI_UPDATE_TAG:-}" ]]; then
        tag_version="${XUI_UPDATE_TAG}"
        requested_tag="${XUI_UPDATE_TAG}"
        msg "${green}Using update tag: ${tag_version}${plain}" "${green}使用更新标签：${tag_version}${plain}"
    else
        tag_version=$("${curl_cmd[@]}" -Ls "https://api.github.com/repos/Lruri-sc/normx/releases/latest" 2> /dev/null | sed -nE 's/.*"tag_name"[[:space:]]*:[[:space:]]*"([^"]+)".*/\1/p')
        if [[ -z "$tag_version" ]]; then
            _fail "ERROR: Failed to fetch the Normx version, it may be due to GitHub API restrictions, please try it later" \
                "错误：无法获取 Normx 的版本，可能是 GitHub API 限制，请稍后重试"
        fi
        if [[ ! "$tag_version" =~ ^v?[0-9]{1,6}\.[0-9]{1,6}(\.[0-9]{1,6})?([.-][0-9A-Za-z.-]+)?$ ]]; then
            _fail "ERROR: GitHub API returned an unexpected Normx version: ${tag_version}" \
                "错误：GitHub API 返回的版本不正确：${tag_version}"
        fi
    fi
    msg "Got Normx latest version: ${tag_version}, beginning the installation..." \
        "Normx 最新版本：${tag_version}，开始安装…"
    # x-ui.rc and the unit files must come from the binary's own release; only the
    # rolling dev build tracks main. x-ui.sh ships in the archive and needs no GitHub check.
    script_ref="${tag_version}"
    if [[ "${tag_version}" == "dev-latest" ]]; then
        script_ref="main"
    fi
    # The unit files are only fetched when the release tarball lacks them, so
    # they are checked at that point instead of here.
    [[ $release == "alpine" ]] && require_repo_files "${script_ref}" "x-ui.rc"
    stage_dir="$(mktemp -d "${parent_dir}/.x-ui-update-stage.XXXXXX")" || _fail "ERROR: Failed to create staging directory in ${parent_dir}" \
        "错误：无法在 ${parent_dir} 中创建临时目录"
    archive="${stage_dir}/x-ui-linux-$(arch).tar.gz"
    "${curl_cmd[@]}" -fLRo "${archive}" "https://github.com/Lruri-sc/normx/releases/download/${tag_version}/x-ui-linux-$(arch).tar.gz" 2> /dev/null
    if [[ $? -ne 0 ]]; then
        _fail "ERROR: Failed to download Normx, please be sure that your server can access GitHub" \
            "错误：Normx 下载失败，请确认服务器能访问 GitHub"
    fi
    if [[ ! -s "${archive}" ]]; then
        _fail "ERROR: Downloaded Normx release archive is empty, please be sure that your server can access GitHub" \
            "错误：下载的 Normx 安装包为空，请确认服务器能访问 GitHub"
    fi
    verify_release_checksum "https://github.com/Lruri-sc/normx/releases/download/${tag_version}/x-ui-linux-$(arch).tar.gz" "${archive}" "${requested_tag}" || _fail "ERROR: Release checksum verification failed. The current installation is untouched." \
        "错误：安装包校验失败，现有安装未受影响"

    # Extract and verify the release archive in staging BEFORE stopping or
    # modifying the live installation, so corrupt downloads never brick the panel.
    msg "${green}Verifying new Normx release archive...${plain}" "${green}正在检查新的安装包…${plain}"
    if ! tar -xzf "${archive}" -C "${stage_dir}" > /dev/null 2>&1; then
        _fail "ERROR: Failed to extract the Normx release archive. The current installation is untouched." \
            "错误：Normx 安装包解压失败，现有安装未受影响"
    fi
    rm -f "${archive}"
    if [[ -L "${stage_dir}/x-ui" || ! -d "${stage_dir}/x-ui" ]] ||
        ! is_nonempty_regular_file "${stage_dir}/x-ui/x-ui" ||
        ! is_nonempty_regular_file "${stage_dir}/x-ui/x-ui.sh"; then
        _fail "ERROR: Extracted release must contain a real x-ui directory and nonempty regular x-ui and x-ui.sh files. The current installation is untouched." \
            "错误：安装包中没有有效的 x-ui 目录、x-ui 程序或 x-ui.sh，现有安装未受影响"
    fi

    # Download everything before x-ui stops, because its Xray and any panel egress bridge
    # stop with it. Alpine's init script is the only file the archive lacks.
    if [[ $release == "alpine" ]]; then
        msg "${green}Downloading startup unit x-ui.rc...${plain}" "${green}正在下载启动文件 x-ui.rc…${plain}"
        xui_rc_temp="/etc/init.d/x-ui.tmp.$$"
        rm -f "${xui_rc_temp}"
        "${curl_cmd[@]}" -fLRo "${xui_rc_temp}" "https://raw.githubusercontent.com/Lruri-sc/normx/${script_ref}/x-ui.rc" > /dev/null 2>&1
        if [[ $? -ne 0 ]]; then
            _fail "ERROR: Failed to download startup unit x-ui.rc, please be sure that your server can access GitHub" \
                "错误：启动文件 x-ui.rc 下载失败，请确认服务器能访问 GitHub"
        fi
        if [[ ! -s "${xui_rc_temp}" ]]; then
            _fail "ERROR: Downloaded startup unit x-ui.rc is empty, please be sure that your server can access GitHub" \
                "错误：下载的启动文件 x-ui.rc 为空，请确认服务器能访问 GitHub"
        fi
    fi

    if [[ -e "${xui_folder}/" ]]; then
        require_service_unit
        msg "${green}Stopping Normx...${plain}" "${green}正在停止面板…${plain}"
        # Keep the stopped, disabled unit in place so an update can be retried
        # if migration fails before the replacement unit is installed.
        if [[ $release == "alpine" ]]; then
            rc-service x-ui stop > /dev/null 2>&1
            rc-update del x-ui > /dev/null 2>&1
        else
            systemctl stop x-ui > /dev/null 2>&1
            systemctl disable x-ui > /dev/null 2>&1
        fi
        # Kill any leftover mtg (MTProto) sidecars. x-ui runs them outside its own
        # lifecycle, so on Linux a stale one can survive the stop and keep holding
        # an inbound port with an outdated secret, silently breaking new clients.
        # The new panel respawns a clean mtg per inbound on next start.
        pkill -f 'mtg-linux-[^ ]* run ' > /dev/null 2>&1 || true
        pkill -f 'tuic-server.*-c .*bin/tuic/tuic_[0-9]+\.json' > /dev/null 2>&1 || true
        msg "${green}Removing old Normx version...${plain}" "${green}正在删除旧版本…${plain}"
        local template
        for template in x-ui.service x-ui.service.debian x-ui.service.arch x-ui.service.rhel; do
            if [[ ! "${xui_folder}/${template}" -ef "${xui_service}/x-ui.service" ]]; then
                rm -f "${xui_folder}/${template}" > /dev/null 2>&1
            fi
        done
        rm -f "${xui_folder}/x-ui" > /dev/null 2>&1
        rm -f "${xui_folder}/x-ui.sh" > /dev/null 2>&1
        msg "${green}Removing old mtg version...${plain}" "${green}正在删除旧的 mtg…${plain}"
        rm -f "${xui_folder}/bin/mtg-linux-$(arch)" > /dev/null 2>&1
        msg "${green}Removing old xray version...${plain}" "${green}正在删除旧的 Xray…${plain}"
        rm -f "${xui_folder}/bin/xray-linux-$(arch)" > /dev/null 2>&1
        msg "${green}Removing old README and LICENSE file...${plain}" \
            "${green}正在删除旧的 README 和 LICENSE…${plain}"
        rm -f "${xui_folder}/bin/README.md" > /dev/null 2>&1
        rm -f "${xui_folder}/bin/LICENSE" > /dev/null 2>&1
        rm -f "${xui_folder}/bin/tuic-server" > /dev/null 2>&1
        rm -rf "${xui_folder}/bin/tuic" > /dev/null 2>&1
    else
        _fail "ERROR: Normx not installed." "错误：面板未安装"
    fi

    msg "${green}Installing new Normx version...${plain}" "${green}正在安装新版本…${plain}"
    # Tar replaces colliding entries (including running binaries and symlinks).
    # pipefail catches an archive producer failure as well as extraction failure.
    if ! (set -o pipefail; tar -cf - -C "${stage_dir}/x-ui" . | tar -xf - -C "${xui_folder}"); then
        _fail "ERROR: Failed to apply staged x-ui files into ${xui_folder}" "错误：无法将新文件写入 ${xui_folder}"
    fi
    cd "${xui_folder}" || _fail "ERROR: Failed to enter ${xui_folder}" "错误：无法进入 ${xui_folder}"
    if ! is_nonempty_regular_file x-ui || ! is_nonempty_regular_file x-ui.sh; then
        _fail "ERROR: Installed x-ui binary or x-ui.sh is invalid in ${xui_folder}" \
            "错误：${xui_folder} 中的 x-ui 程序或 x-ui.sh 无效"
    fi
    chmod +x x-ui > /dev/null 2>&1

    # Check the system's architecture and rename the file accordingly.
    # The panel binary maps GOARCH=arm to "arm32" (internal/xray/process.go),
    # so the Xray binary must be named xray-linux-arm32; mtg keeps plain "arm".
    if [[ $(arch) == "armv5" || $(arch) == "armv6" || $(arch) == "armv7" ]]; then
        mv bin/xray-linux-$(arch) bin/xray-linux-arm32 > /dev/null 2>&1
        chmod +x bin/xray-linux-arm32 > /dev/null 2>&1
        if [[ -f bin/mtg-linux-$(arch) ]]; then
            mv bin/mtg-linux-$(arch) bin/mtg-linux-arm > /dev/null 2>&1
            chmod +x bin/mtg-linux-arm > /dev/null 2>&1
        fi
    fi

    chmod +x x-ui bin/xray-linux-$(arch) > /dev/null 2>&1
    if [[ -f bin/mtg-linux-arm ]]; then
        chmod +x bin/mtg-linux-arm > /dev/null 2>&1
    elif [[ -f bin/mtg-linux-$(arch) ]]; then
        chmod +x bin/mtg-linux-$(arch) > /dev/null 2>&1
    fi

    # The archive's x-ui.sh is built from the same commit as the binary.
    msg "${green}Installing x-ui.sh script...${plain}" "${green}正在安装 x-ui.sh…${plain}"
    xui_script_temp="/usr/bin/x-ui-temp.$$"
    if ! cp -f x-ui.sh "${xui_script_temp}" || ! mv -f "${xui_script_temp}" /usr/bin/x-ui; then
        rm -f "${xui_script_temp}"
        _fail "ERROR: Failed to install x-ui.sh script" "错误：x-ui.sh 安装失败"
    fi

    xui_script_temp=""
    chmod +x "${xui_folder}/x-ui.sh" > /dev/null 2>&1
    chmod +x /usr/bin/x-ui > /dev/null 2>&1
    link_normx_command
    mkdir -p /var/log/x-ui > /dev/null 2>&1

    msg "${green}Changing owner...${plain}" "${green}正在设置文件所有者…${plain}"
    chown -R root:root ${xui_folder} > /dev/null 2>&1

    if [[ -f /usr/local/libexec/3x-ui-pg-maintenance ]]; then
        msg "${green}Refreshing PostgreSQL maintenance runner...${plain}" \
            "${green}正在更新 PostgreSQL 维护程序…${plain}"
        if install -m 0755 -o root -g root "${xui_folder}/x-ui" /usr/local/libexec/3x-ui-pg-maintenance.new; then
            mv -f /usr/local/libexec/3x-ui-pg-maintenance.new /usr/local/libexec/3x-ui-pg-maintenance
        else
            rm -f /usr/local/libexec/3x-ui-pg-maintenance.new
            _fail "ERROR: Failed to refresh PostgreSQL maintenance runner" "错误：PostgreSQL 维护程序更新失败"
        fi
    fi

    if [ -f "${xui_folder}/bin/config.json" ]; then
        msg "${green}Changing on config file permissions...${plain}" "${green}正在设置配置文件权限…${plain}"
        chmod 640 ${xui_folder}/bin/config.json > /dev/null 2>&1
    fi

    # Finish the schema/data migrations before the service starts.
    msg "${green}Migrating database...${plain}" "${green}正在迁移数据库…${plain}"
    if ! panel_cli migrate; then
        if [[ $release == "alpine" ]]; then
            rm -f "${xui_rc_temp}"
        fi
        _fail "ERROR: Database migration failed; Normx was not started. Fix the migration error and rerun the update." \
            "错误：数据库迁移失败，面板未启动。请解决迁移错误后重新更新"
    fi
    setup_fail2ban

    if [[ $release == "alpine" ]]; then
        msg "${green}Installing startup unit x-ui.rc...${plain}" "${green}正在安装启动文件 x-ui.rc…${plain}"
        mv -f "${xui_rc_temp}" /etc/init.d/x-ui
        if [[ $? -ne 0 ]]; then
            rm -f "${xui_rc_temp}"
            _fail "ERROR: Failed to install startup unit x-ui.rc" "错误：启动文件 x-ui.rc 安装失败"
        fi
        xui_rc_temp=""
        chmod +x /etc/init.d/x-ui > /dev/null 2>&1
        chown root:root /etc/init.d/x-ui > /dev/null 2>&1
        rc-update add x-ui > /dev/null 2>&1
        rc-service x-ui start > /dev/null 2>&1
    else
        if [ -f "x-ui.service" ]; then
            msg "${green}Installing systemd unit...${plain}" "${green}正在安装 systemd 服务…${plain}"
            if ! _install_xui_service_unit "x-ui.service" "false"; then
                msg "${red}Failed to copy x-ui.service${plain}" "${red}x-ui.service 复制失败${plain}"
                exit 1
            fi
        else
            service_installed=false
            case "${release}" in
                ubuntu | debian | armbian)
                    if [ -f "x-ui.service.debian" ]; then
                        msg "${green}Installing debian-like systemd unit...${plain}" \
                            "${green}正在安装 Debian 系的 systemd 服务…${plain}"
                        if _install_xui_service_unit "x-ui.service.debian" "false"; then
                            service_installed=true
                        fi
                    fi
                    ;;
                arch | manjaro | parch)
                    if [ -f "x-ui.service.arch" ]; then
                        msg "${green}Installing arch-like systemd unit...${plain}" \
                            "${green}正在安装 Arch 系的 systemd 服务…${plain}"
                        if _install_xui_service_unit "x-ui.service.arch" "false"; then
                            service_installed=true
                        fi
                    fi
                    ;;
                *)
                    if [ -f "x-ui.service.rhel" ]; then
                        msg "${green}Installing rhel-like systemd unit...${plain}" \
                            "${green}正在安装 RHEL 系的 systemd 服务…${plain}"
                        if _install_xui_service_unit "x-ui.service.rhel" "false"; then
                            service_installed=true
                        fi
                    fi
                    ;;
            esac

            # If service file not found in tar.gz, download from GitHub
            if [ "$service_installed" = false ]; then
                msg "${yellow}Service files not found in tar.gz, downloading from GitHub...${plain}" \
                    "${yellow}安装包中没有服务文件，正在从 GitHub 下载…${plain}"
                case "${release}" in
                    ubuntu | debian | armbian)
                        service_unit_url="https://raw.githubusercontent.com/Lruri-sc/normx/${script_ref}/x-ui.service.debian"
                        ;;
                    arch | manjaro | parch)
                        service_unit_url="https://raw.githubusercontent.com/Lruri-sc/normx/${script_ref}/x-ui.service.arch"
                        ;;
                    *)
                        service_unit_url="https://raw.githubusercontent.com/Lruri-sc/normx/${script_ref}/x-ui.service.rhel"
                        ;;
                esac

                if ! _install_xui_service_unit "$service_unit_url" "true"; then
                    msg "${red}Failed to install x-ui.service from GitHub (${script_ref}) -- the release tarball did not ship one either${plain}" \
                        "${red}无法从 GitHub（${script_ref}）安装 x-ui.service，安装包中也没有该文件${plain}"
                    exit 1
                fi
            fi
        fi
        chown root:root ${xui_service}/x-ui.service > /dev/null 2>&1
        chmod 644 ${xui_service}/x-ui.service > /dev/null 2>&1
        systemctl daemon-reload > /dev/null 2>&1
        systemctl enable x-ui > /dev/null 2>&1
        systemctl start x-ui > /dev/null 2>&1
    fi

    config_after_update

    msg "${green}Normx ${tag_version}${plain} updating finished, it is running now..." \
        "${green}Normx ${tag_version}${plain} 更新完成，正在运行"
    echo -e ""
    show_usage
}

msg "${green}Running...${plain}" "${green}开始运行…${plain}"
prepare_update_environment
require_service_unit
require_writable_update_paths
install_base
update_x-ui $1
