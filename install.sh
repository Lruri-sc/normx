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

# check root
[[ $EUID -ne 0 ]] && msg "${red}Fatal error: ${plain} Please run this script with root privilege \n " \
    "${red}请使用 root 权限运行此脚本${plain}\n" && exit 1

# Non-interactive mode: triggered explicitly via XUI_NONINTERACTIVE=1, or
# implicitly when stdin is not a TTY (e.g. `curl ... | bash`, cloud-init).
# In this mode every prompt below is replaced by an env var or a sane default.
if [[ "${XUI_NONINTERACTIVE:-0}" == "1" ]] || [[ ! -t 0 ]]; then
    NONINTERACTIVE=1
else
    NONINTERACTIVE=0
fi
export NONINTERACTIVE

settle_language "$NONINTERACTIVE"

# Check OS and set release variable
if [[ -f /etc/os-release ]]; then
    source /etc/os-release
    release=$ID
elif [[ -f /usr/lib/os-release ]]; then
    source /usr/lib/os-release
    release=$ID
else
    msg "Failed to check the system OS, please contact the author!" "无法识别当前操作系统" >&2
    exit 1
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
        *) msg "${green}Unsupported CPU architecture! ${plain}" \
            "${green}不支持的 CPU 架构${plain}" && rm -f "$(realpath "$0")" && exit 1 ;;
    esac
}

msg "Arch: $(arch)" "架构：$(arch)"

# Simple helpers
is_ipv4() {
    [[ "$1" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]] && return 0 || return 1
}
# BEGIN GENERATED IP SSL HELPERS
# shellcheck shell=bash
# Shared IP-certificate helpers, embedded into both standalone entry points after terminal.sh.
# Keep this file free of top-level work and optional runtime dependencies.

ip_ssl_ipv4() {
    local value="$1" octet
    local -a octets
    [[ "$value" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] || return 1
    IFS=. read -r -a octets <<< "$value"
    for octet in "${octets[@]}"; do
        [[ "$octet" =~ ^(0|[1-9][0-9]{0,2})$ ]] && ((10#$octet <= 255)) || return 1
    done
}

ip_ssl_expand_ipv6() {
    local value="$1" prefix tail group count missing i
    local -a octets left=() right=() groups=()
    if [[ "$value" == *.* ]]; then
        tail="${value##*:}"
        ip_ssl_ipv4 "$tail" || return 1
        [[ "$value" == *:* ]] || return 1
        IFS=. read -r -a octets <<< "$tail"
        printf -v tail '%x:%x' "$((10#${octets[0]} * 256 + 10#${octets[1]}))" "$((10#${octets[2]} * 256 + 10#${octets[3]}))"
        value="${value%:*}:$tail"
    fi
    [[ "$value" =~ ^[[:xdigit:]:]+$ && "$value" != *:::* ]] || return 1
    [[ "$value" != :* || "$value" == ::* ]] || return 1
    [[ "$value" != *: || "$value" == *:: ]] || return 1
    if [[ "$value" == *::* ]]; then
        prefix="${value%%::*}"
        tail="${value#*::}"
        [[ "$tail" != *::* ]] || return 1
        [[ -z "$prefix" ]] || IFS=: read -r -a left <<< "$prefix"
        [[ -z "$tail" ]] || IFS=: read -r -a right <<< "$tail"
        count=$((${#left[@]} + ${#right[@]}))
        ((count < 8)) || return 1
        missing=$((8 - count))
        groups=("${left[@]}")
        for ((i = 0; i < missing; i++)); do groups+=(0); done
        groups+=("${right[@]}")
    else
        [[ "$value" != :* && "$value" != *: ]] || return 1
        IFS=: read -r -a groups <<< "$value"
        ((${#groups[@]} == 8)) || return 1
    fi
    for group in "${groups[@]}"; do
        [[ "$group" =~ ^[[:xdigit:]]{1,4}$ ]] || return 1
    done
    for ((i = 0; i < 8; i++)); do
        ((i == 0)) || printf ':'
        printf '%04x' "$((16#${groups[i]}))"
    done
    printf '\n'
}

is_ipv6() { ip_ssl_expand_ipv6 "$1" > /dev/null; }

ip_ssl_public_ipv6() {
    local expanded first second
    expanded=$(ip_ssl_expand_ipv6 "$1") || return 1
    first="${expanded%%:*}"
    second="${expanded#*:}"; second="${second%%:*}"
    ((16#$first >= 0x2000 && 16#$first <= 0x3fff)) || return 1
    # Exclude protocol assignments, documentation and deprecated 6to4 space.
    [[ "$first" != 2002 ]] || return 1
    [[ "$first:$second" != 2001:0db8 ]] || return 1
    [[ "$first" != 2001 ]] || ((16#$second >= 0x0200)) || return 1
    [[ "$first" != 3fff ]] || ((16#$second >= 0x1000)) || return 1
}

ip_ssl_detect_ipv6() {
    command -v ip > /dev/null 2>&1 || return 0
    local source preferred='' line cidr address expanded label rank i
    local -a fields stable=() privacy=() chosen=()
    local -A seen=()
    # This consults the kernel route table; it sends no packet to the target.
    source=$(ip -6 route get 2606:4700:4700::1111 2> /dev/null | awk '{for(i=1;i<NF;i++)if($i=="src"){print $(i+1);exit}}') || source=''
    if [[ -n "$source" ]]; then preferred=$(ip_ssl_expand_ipv6 "$source") || preferred=''; fi
    while IFS= read -r line; do
        [[ " $line " == *' scope global '* ]] || continue
        case " $line " in
            *' tentative '*|*' optimistic '*|*' deprecated '*|*' dadfailed '*|*' detached '*|*' preferred_lft 0sec '*) continue ;;
        esac
        IFS=' ' read -r -a fields <<< "$line"
        cidr=''
        for ((i=0; i+1<${#fields[@]}; i++)); do
            if [[ "${fields[i]}" == inet6 ]]; then cidr="${fields[i+1]}"; break; fi
        done
        [[ "$cidr" =~ ^([^/]+)/([0-9]{1,3})$ ]] || continue
        ((10#${BASH_REMATCH[2]} <= 128)) || continue
        address="${BASH_REMATCH[1]}"
        ip_ssl_public_ipv6 "$address" || continue
        expanded=$(ip_ssl_expand_ipv6 "$address") || continue
        if [[ -n "${seen[$expanded]:-}" ]]; then
            [[ "${seen[$expanded]}" == temporary && " $line " != *' temporary '* ]] || continue
        fi
        label=stable; rank=1
        if [[ "$expanded" == "$preferred" ]]; then label='default route'; rank=0; fi
        if [[ " $line " == *' temporary '* ]]; then
            seen[$expanded]=temporary
            privacy+=("$rank"$'\t'"$address"$'\t'"temporary")
        else
            seen[$expanded]=stable
            stable+=("$rank"$'\t'"$address"$'\t'"$label")
        fi
    done < <(ip -o -6 addr show up scope global 2> /dev/null || true)
    if ((${#stable[@]})); then chosen=("${stable[@]}"); else chosen=("${privacy[@]}"); fi
    ((${#chosen[@]})) || return 0
    printf '%s\n' "${chosen[@]}" | LC_ALL=C sort -t $'\t' -k1,1n -k2,2 | cut -f2-
}

ip_ssl_label() {
    case "$1" in
        'default route') L 'default route' '默认路由' ;;
        temporary) L 'temporary' '临时地址' ;;
        *) L 'stable' '固定地址' ;;
    esac
}

ip_ssl_select_ipv6() {
    local interactive="$1" configured="${2:-}" row address answer selection i
    local -a candidates=() labels=()
    if [[ -n "$configured" ]]; then
        if ! ip_ssl_public_ipv6 "$configured"; then
            msg "Invalid public IPv6 in XUI_SSL_IPV6: $configured" "XUI_SSL_IPV6 不是有效的公网 IPv6 地址：$configured" >&2
            return 1
        fi
        printf '%s\n' "$configured"
        return 0
    fi
    [[ "$interactive" == 1 ]] || return 0
    msg 'Detecting public IPv6 addresses...' '正在检测公网 IPv6 地址…' >&2
    while IFS=$'\t' read -r address row; do
        [[ -n "$address" ]] || continue
        candidates+=("$address"); labels+=("$row")
    done < <(ip_ssl_detect_ipv6)
    address=''
    if ((${#candidates[@]} == 1)); then
        address="${candidates[0]}"
        msg "\nDetected IPv6 (${labels[0]}):\n$address" "\n检测到 IPv6（$(ip_ssl_label "${labels[0]}")）：\n$address" >&2
    elif ((${#candidates[@]} > 1)); then
        msg '\nDetected IPv6 candidates:' '\n检测到多个 IPv6 地址：' >&2
        for ((i=0;i<${#candidates[@]};i++)); do printf '%d) %s (%s)\n' "$((i+1))" "${candidates[i]}" "$(ip_ssl_label "${labels[i]}")" >&2; done
        while true; do
            L 'Choose a number, m for manual entry, or Enter to skip: ' '请输入编号，输入 m 手动填写，直接回车跳过：' >&2
            IFS= read -r selection || selection=''
            [[ -n "$selection" ]] || return 0
            [[ "$selection" != m && "$selection" != M ]] || break
            if [[ "$selection" =~ ^[0-9]{1,5}$ ]] && ((10#$selection >= 1 && 10#$selection <= ${#candidates[@]})); then
                address="${candidates[10#$selection-1]}"; break
            fi
            msg 'Invalid selection.' '选项无效' >&2
        done
    else
        msg 'No suitable public IPv6 address was detected.' '没有检测到可用的公网 IPv6 地址' >&2
    fi
    if [[ -n "$address" ]]; then
        if [[ "${labels[*]}" == *temporary* ]]; then
            msg 'Temporary IPv6 addresses can change; renewal requires this address to remain reachable.' \
                '临时 IPv6 地址可能会变化，而续期要求该地址保持可访问' >&2
        fi
        while true; do
            L "Include $address in the SSL certificate? [y/N]: " "将 $address 加入 SSL 证书吗？[y/N]：" >&2
            IFS= read -r answer || answer=''
            case "$answer" in
                y|Y) printf '%s\n' "$address"; return 0 ;;
                n|N|'') break ;;
                *) msg 'Please answer y or n.' '请输入 y 或 n' >&2 ;;
            esac
        done
    fi
    while true; do
        L 'Enter a public IPv6 address manually or press Enter to skip: ' '请输入公网 IPv6 地址，直接回车跳过：' >&2
        IFS= read -r address || address=''
        address="${address#"${address%%[![:space:]]*}"}"
        address="${address%"${address##*[![:space:]]}"}"
        [[ -n "$address" ]] || return 0
        if ip_ssl_public_ipv6 "$address"; then printf '%s\n' "$address"; return 0; fi
        msg 'Invalid public IPv6 address. Enter one address, without a subnet or zone ID.' \
            '公网 IPv6 地址不正确，请只填写一个地址，不要包含子网或区域标识' >&2
    done
}

ip_ssl_dual_stack_probe() (
    local port="$1" probe_dir pid4='' pid6='' attempt body4 body6 serve
    local marker="xui-acme-$$-$RANDOM"
    [[ "$port" =~ ^[0-9]{1,5}$ ]] && ((10#$port >= 1 && 10#$port <= 65535)) || return 1
    command -v socat > /dev/null 2>&1 && command -v curl > /dev/null 2>&1 || return 1
    probe_dir=$(mktemp -d) || return 1
    trap '[[ -z "$pid4" ]] || { kill "$pid4" 2>/dev/null || true; wait "$pid4" 2>/dev/null || true; }; [[ -z "$pid6" ]] || { kill "$pid6" 2>/dev/null || true; wait "$pid6" 2>/dev/null || true; }; rm -rf -- "$probe_dir"' EXIT
    serve="sleep 0.1; echo 'HTTP/1.0 200 OK'; echo 'Content-Length\: ${#marker}'; echo ''; printf '%s' '$marker'"
    socat "TCP4-LISTEN:$port,crlf,reuseaddr,fork" "SYSTEM:$serve" > /dev/null 2>"$probe_dir/v4.log" &
    pid4=$!
    socat "TCP6-LISTEN:$port,crlf,reuseaddr,fork,ipv6only=1" "SYSTEM:$serve" > /dev/null 2>"$probe_dir/v6.log" &
    pid6=$!
    for ((attempt=0;attempt<10;attempt++)); do
        body4=$(curl --noproxy '*' -4 --silent --fail --connect-timeout 1 --max-time 2 "http://127.0.0.1:$port/" 2> /dev/null) || body4=''
        body6=$(curl --noproxy '*' -6 --silent --fail -g --connect-timeout 1 --max-time 2 "http://[::1]:$port/" 2> /dev/null) || body6=''
        [[ "$body4" != "$marker" || "$body6" != "$marker" ]] || return 0
        if ! kill -0 "$pid4" 2> /dev/null || ! kill -0 "$pid6" 2> /dev/null; then break; fi
        sleep 0.1
    done
    return 1
)

ip_ssl_prepare_listener() {
    local acme="$1" port="$2" ipv6="${3:-}" line version='' major minor patch
    IP_SSL_LISTEN_ARGS=(--listen-v4)
    [[ -n "$ipv6" ]] || return 0
    while IFS= read -r line; do
        if [[ "$line" =~ ^v?([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})($|[^0-9]) ]]; then
            major="${BASH_REMATCH[1]}"; minor="${BASH_REMATCH[2]}"; patch="${BASH_REMATCH[3]}"
            if ((10#$major > 3 || (10#$major == 3 && (10#$minor > 1 || (10#$minor == 1 && 10#$patch >= 5))))); then version=1; fi
            break
        fi
    done < <("$acme" --version 2> /dev/null)
    if [[ -z "$version" ]]; then
        msg 'Dual-stack IP certificates require acme.sh 3.1.5 or newer. Upgrade acme.sh and retry; the confirmed IPv6 was not omitted.' \
            '同时包含 IPv4 和 IPv6 的证书需要 acme.sh 3.1.5 或更高版本，请升级后重试。没有改为只用 IPv4 申请' >&2
        return 1
    fi
    if ! ip_ssl_dual_stack_probe "$port"; then
        msg "Cannot serve HTTP-01 over both IPv4 and IPv6 on port $port. Check socat, IPv6 support and port conflicts. No certificate request was sent." \
            "无法在端口 $port 上同时通过 IPv4 和 IPv6 完成 HTTP-01 验证，请检查 socat、IPv6 支持和端口占用。没有提交证书申请" >&2
        return 1
    fi
    # Consumed as an array by the standalone installer and menu entry points.
    # shellcheck disable=SC2034
    IP_SSL_LISTEN_ARGS=(--listen-v4 --listen-v6)
}

ip_ssl_shell_quote() {
    local value="$1"
    value="${value//\'/\'\\\'\'}"
    printf "'%s'" "$value"
}

ip_ssl_enable_openrc_cron() {
    [[ "$1" == alpine ]] || return 0
    if rc-service crond status >/dev/null 2>&1; then return 0; fi
    if ! rc-update add dcron default || ! rc-service dcron start; then
        msg 'Could not enable the OpenRC cron service for IP certificate renewal.' \
            '无法启用 OpenRC 的 cron 服务，IP 证书不能自动续期' >&2
        return 1
    fi
}

# The public paths always resolve through one generation pointer after migration.
ip_ssl_link() {
    local state="$1" target="$2" link="$3"
    rm -f -- "$state/pending/link" &&
        ln -s -- "$target" "$state/pending/link" &&
        mv -Tf -- "$state/pending/link" "$link"
}

ip_ssl_lock() {
    local dir="$1" state="$1/.xui-ip-ssl"
    command -v flock >/dev/null || { msg 'IP certificates require flock. Install it and retry.' 'IP 证书需要 flock，请安装后重试' >&2; return 1; }
    umask 077
    mkdir -p -- "$dir" || return 1
    [[ -d "$dir" && ! -L "$dir" && -O "$dir" ]] || return 1
    chmod go-w -- "$dir" || return 1
    [[ ! -L "$state" ]] && mkdir -p -- "$state" && [[ -O "$state" ]] && chmod 700 -- "$state" || return 1
    exec 9>>"$state/lock" || return 1
    flock -x 9
}

# An old cron can have sourced a legacy config already. Check on both sides
# of retiring its entries. Managed renewals always take the destination lock.
ip_ssl_legacy_busy() {
    local acme="$1" cmdline arg found action
    for cmdline in /proc/[0-9]*/cmdline; do
        [[ -r "$cmdline" ]] || continue
        found=0 action=0
        {
            while IFS= read -r -d '' arg; do
                if [[ "$arg" == "$acme" ]]; then
                    found=1
                elif ((found)); then
                    case "$arg" in
                        --cron|--renew|--renew-all|--renewAll|--renewall|--issue|--install-cert|--installcert|--deploy) action=1 ;;
                    esac
                fi
            done
        } < "$cmdline" 2>/dev/null || continue
        if ((found && action)); then return 0; fi
    done
    return 1
}

ip_ssl_retire_legacy() {
    local state="$1" acme="$2" ipv4="$3" dir="$4" gen="$5" home="$6"
    local entry name conf value destination destinations
    local -a retire=()
    for entry in "$home"/*; do
        [[ -d "$entry" && ! -L "$entry" ]] || continue
        name="${entry##*/}"
        ip_ssl_ipv4 "${name%_ecc}" || continue
        conf="$entry/${name%_ecc}.conf"
        [[ -f "$conf" ]] || continue
        # Retire every legacy IP entry sharing this destination, including an older primary IP.
        destinations=$(sed -n "s/^Le_Real\(FullChain\|Cert\|Key\|CACert\)Path='\(.*\)'$/\2/p" "$conf") || return 1
        while IFS= read -r value; do
            case "${value##*/}" in fullchain.pem|privkey.pem) ;; *) continue ;; esac
            destination=$(cd -P -- "${value%/*}" 2>/dev/null && pwd -P) || continue
            if [[ "$destination" == "$dir" ]]; then
                retire+=("$name")
                break
            fi
        done <<< "$destinations"
    done
    # Retire unfinished orders for this IP. A completed cert without saved
    # destinations may be in use directly by another service.
    for name in "$ipv4" "${ipv4}_ecc"; do
        entry="$home/$name"
        conf="$entry/$ipv4.conf"
        [[ -d "$entry" && ! -L "$entry" ]] || continue
        [[ ! -s "$entry/fullchain.cer" && ! -s "$entry/$ipv4.cer" ]] || continue
        if [[ ! -f "$conf" ]] || ! grep -Eq "^Le_(Real(Cert|Key|CACert|FullChain)Path|(Pre|Post|Renew|Deploy)Hook|ReloadCmd)='[^']+" "$conf"; then
            retire+=("$name")
        fi
    done
    ((${#retire[@]})) || return 0
    # A scheduled runner must be able to restore retired entries after SIGKILL.
    ip_ssl_schedule "$state" "${acme%/*}" || return 1
    if ip_ssl_legacy_busy "$acme"; then
        msg 'Wait for the existing acme.sh command to finish, then retry IP certificate setup.' \
            '已有 acme.sh 命令正在运行，请等它结束后再设置 IP 证书' >&2
        return 1
    fi
    for name in "${retire[@]}"; do
        [[ -d "$home/$name" ]] || continue
        # Journal before the same-directory rename so a crash can restore it.
        printf '%s\n' "$name" >> "$state/pending/legacy" &&
            mv -T -- "$home/$name" "$home/.xui-retired-$gen-$name" || return 1
    done
    if ip_ssl_legacy_busy "$acme"; then
        msg 'An existing acme.sh command started during migration. Retry IP certificate setup after it exits.' \
            '迁移过程中有 acme.sh 命令开始运行，请等它结束后再设置 IP 证书' >&2
        return 1
    fi
}

ip_ssl_recover() {
    local dir="$1" state="$1/.xui-ip-ssl" pending="$1/.xui-ip-ssl/pending"
    local gen home='' current='' entry held file name failed=0 previous=''
    # These directories are unpublished work or journals already detached from recovery.
    if ! rm -rf -- "$state/pending-init" "$state/pending-cleanup"; then
        msg "Could not remove disposable IP certificate files at $state." "无法删除 $state 中的 IP 证书临时文件" >&2
        return 1
    fi
    [[ -e "$pending" || -L "$pending" ]] || return 0
    if [[ ! -d "$pending" || -L "$pending" || ! -f "$pending/generation" ]] ||
        ! IFS= read -r gen < "$pending/generation" || [[ ! "$gen" =~ ^gen\.[a-zA-Z0-9]+$ ]]; then
        msg "Invalid IP certificate generation journal. Keep recovery files at $pending." \
            "IP 证书的版本记录无效，请保留 $pending 中的恢复文件" >&2
        return 1
    fi
    current=$(readlink -- "$state/current") || current=''
    if [[ -f "$pending/home" ]] && ! IFS= read -r home < "$pending/home"; then
        msg "Invalid ACME home in the IP certificate journal. Keep recovery files at $pending." \
            "IP 证书记录中的 ACME 目录无效，请保留 $pending 中的恢复文件" >&2
        return 1
    fi

    if [[ "$current" == "$gen" ]]; then
        # Commit is the pointer swap. Never roll back a committed generation.
        if [[ -f "$pending/legacy" ]]; then
            while IFS= read -r entry; do
                ip_ssl_ipv4 "${entry%_ecc}" && [[ -n "$home" ]] &&
                    rm -rf -- "$home/.xui-retired-$gen-$entry" || failed=1
            done < "$pending/legacy"
        fi
        if [[ -f "$state/$gen/previous" ]]; then IFS= read -r previous < "$state/$gen/previous" || failed=1; fi
        for entry in "$state"/gen.*; do
            name="${entry##*/}"
            [[ "$name" != "$gen" && "$name" != "$previous" ]] || continue
            rm -rf -- "$entry" || failed=1
        done
    else
        if [[ -f "$pending/live-changing" ]]; then
            for file in fullchain.pem privkey.pem; do
                if [[ -e "$pending/live/$file" || -L "$pending/live/$file" ]]; then
                    rm -f -- "$pending/restore" &&
                        cp -a -- "$pending/live/$file" "$pending/restore" &&
                        mv -Tf -- "$pending/restore" "$dir/$file" || failed=1
                else
                    rm -f -- "$dir/$file" || failed=1
                fi
            done
        fi
        # Keep stock cron away from the public paths until the original file
        # types are restored. A failed restore may still leave a live alias.
        if ((!failed)) && [[ -f "$pending/legacy" ]]; then
            while IFS= read -r entry; do
                if ! ip_ssl_ipv4 "${entry%_ecc}" || [[ -z "$home" ]]; then failed=1; continue; fi
                held="$home/.xui-retired-$gen-$entry"
                if [[ -e "$held" ]]; then
                    if [[ -e "$home/$entry" || -L "$home/$entry" ]] ||
                        ! mv -T -- "$held" "$home/$entry"; then
                        msg "ACME recovery copy remains at $held" "ACME 恢复副本保留在 $held" >&2
                        failed=1
                    fi
                elif [[ ! -d "$home/$entry" ]]; then
                    failed=1
                fi
            done < "$pending/legacy"
        fi
        if ((!failed)); then rm -rf -- "${state:?}/${gen:?}" || failed=1; fi
    fi
    if ((failed)); then
        msg "IP certificate recovery could not complete. Keep recovery files at $pending and retry after resolving the error." \
            "IP 证书恢复未完成，请保留 $pending 中的恢复文件，解决错误后重试" >&2
        return 1
    fi
    # Remove the journal from the recovery path before deleting any of its files.
    if ! rm -f -- "$state/staging/fullchain.pem" "$state/staging/privkey.pem" ||
        ! mv -T -- "$pending" "$state/pending-cleanup"; then
        msg "Could not detach the IP certificate journal at $pending" "无法移走 IP 证书记录 $pending" >&2
        return 1
    fi
    if ! rm -rf -- "$state/pending-cleanup"; then
        msg "Could not remove the disposable IP certificate journal at $state/pending-cleanup" \
            "无法删除 IP 证书的临时记录 $state/pending-cleanup" >&2
        return 1
    fi
}

ip_ssl_aliases() {
    local dir="$1" state="$1/.xui-ip-ssl" pending="$1/.xui-ip-ssl/pending"
    local file seed
    if [[ -f "$state/current/config" ]]; then
        for file in fullchain.pem privkey.pem; do
            [[ "$(readlink -- "$dir/$file")" == ".xui-ip-ssl/current/$file" ]] || return 1
        done
        return 0
    fi
    # The seed contains the original bytes, so converting either alias first
    # still exposes the same pair. The journal keeps the original file types.
    seed=$(mktemp -d "$state/gen.XXXXXX") || return 1
    for file in fullchain.pem privkey.pem; do
        if [[ -e "$pending/live/$file" || -L "$pending/live/$file" ]]; then
            # Follow the original live symlink relative to its own directory.
            cp -pL -- "$dir/$file" "$seed/$file" || return 1
        fi
    done
    ip_ssl_link "$state" "${seed##*/}" "$state/current" &&
        touch "$pending/live-changing" || return 1
    for file in fullchain.pem privkey.pem; do
        ip_ssl_link "$state" ".xui-ip-ssl/current/$file" "$dir/$file" || return 1
    done
}

ip_ssl_validate_pair() {
    local chain="$1" key="$2" ipv4="$3" ipv6="$4" cert_pub key_pub
    [[ -s "$chain" && -s "$key" ]] &&
        openssl crl2pkcs7 -nocrl -certfile "$chain" -out /dev/null &&
        openssl verify -purpose sslserver -untrusted "$chain" -verify_ip "$ipv4" "$chain" >/dev/null || return 1
    [[ -z "$ipv6" ]] || openssl verify -purpose sslserver -untrusted "$chain" -verify_ip "$ipv6" "$chain" >/dev/null || return 1
    cert_pub=$(openssl x509 -in "$chain" -pubkey -noout) &&
        key_pub=$(openssl pkey -in "$key" -passin pass: -pubout) &&
        [[ -n "$cert_pub" && "$cert_pub" == "$key_pub" ]]
}

ip_ssl_reload() {
    local gen="$1" reload="$2"
    if sh -c "$reload" 9>&-; then
        rm -f -- "$gen/reload-pending" ||
            msg 'Could not clear the IP certificate reload marker.' '无法清除 IP 证书的重载标记' >&2
    else
        msg 'A valid certificate is installed. Panel reload failed and will be retried by the IP certificate job.' \
            '证书已安装且有效，但面板重载失败，IP 证书任务会自动重试' >&2
    fi
}

ip_ssl_schedule() (
    local state="$1" home="$2" command line existing
    [[ "$state" != *[$'\n\r%']* ]] || return 1
    # Different destinations share the user's crontab, but can order and stage in parallel.
    exec 8>>"$home/.xui-ip-crontab.lock" && flock -x 8 || return 1
    command=$(ip_ssl_shell_quote "$state/renew-v1")
    line="19 * * * * $command # x-ui managed IP certificate"
    if ! existing=$(LC_ALL=C crontab -l 2>&1); then
        case "$existing" in
            *"no crontab for "*|*"No such file or directory"*) existing='' ;;
            *) msg "Could not read crontab: $existing" "无法读取 crontab：$existing" >&2; return 1 ;;
        esac
    fi
    if grep -Fxq -- "$line" <<< "$existing"; then return 0; fi
    { printf '%s\n' "$existing"; printf '%s\n' "$line"; } | crontab -
)

ip_ssl_account_config() (
    local home="$1" cert_home="$2" ACCOUNT_CONF_PATH=''
    # acme.sh sources account.conf after parsing --cert-home, so a saved
    # CERT_HOME overrides the command line. Keep this override private.
    if [[ -f "$home/account.conf" ]]; then
        # shellcheck disable=SC1091
        source "$home/account.conf" || return 1
    fi
    local original="${ACCOUNT_CONF_PATH:-$home/account.conf}"
    if [[ -f "$original" ]]; then cat -- "$original" || return 1; fi
    printf '\nCERT_HOME=%s\n' "$(ip_ssl_shell_quote "$cert_home")"
)

ip_ssl_legacy_home() (
    local home="$1" ACCOUNT_CONF_PATH='' CERT_HOME=''
    if [[ -f "$home/account.conf" ]]; then
        # shellcheck disable=SC1091
        source "$home/account.conf" || return 1
    fi
    if [[ -n "$ACCOUNT_CONF_PATH" && -f "$ACCOUNT_CONF_PATH" ]]; then
        # shellcheck disable=SC1090
        source "$ACCOUNT_CONF_PATH" || return 1
    fi
    printf '%s\n' "${CERT_HOME:-$home}"
)

ip_ssl_transaction() (
    local action="$1" acme="$2" ipv4="$3" ipv6="$4" port="$5" dir="$6" reload="$7"
    local state="$dir/.xui-ip-ssl" pending="$dir/.xui-ip-ssl/pending" home="${acme%/*}"
    local work gen file previous rc legacy_home stage="$state/staging" pending_init="$state/pending-init"
    local -a scope domains=(-d "$ipv4")
    mkdir -- "$pending_init" || return 1
    # Recovery runs under the caller's flock, including on normal exit.
    trap 'rc=$?; ip_ssl_recover "$dir" || rc=1; exit "$rc"' EXIT
    trap 'exit 130' INT
    trap 'exit 143' TERM
    trap 'exit 129' HUP

    # Publish only a journal with a complete generation record.
    work=$(mktemp -d "$pending_init/gen.XXXXXX") || return 1
    gen="${work##*/}"
    printf '%s\n' "$gen" > "$pending_init/generation" &&
        mkdir -- "$work/acme" "$pending_init/live" &&
        mv -T -- "$pending_init" "$pending" &&
        mv -T -- "$pending/$gen" "$state/$gen" || return 1
    work="$state/$gen"
    if [[ "$action" == issue ]]; then
        legacy_home=$(ip_ssl_legacy_home "$home") || return 1
        [[ "$legacy_home" == /* && "$legacy_home" != *[$'\n\r']* ]] || return 1
        printf '%s\n' "$legacy_home" > "$pending/home" &&
            ip_ssl_retire_legacy "$state" "$acme" "$ipv4" "$dir" "$gen" "$legacy_home" || return 1
    fi
    for file in fullchain.pem privkey.pem; do
        [[ ! -e "$dir/$file" && ! -L "$dir/$file" ]] ||
            cp -a -- "$dir/$file" "$pending/live/$file" || return 1
    done
    if [[ -f "$state/current/config" ]]; then
        previous=$(readlink -- "$state/current") &&
            printf '%s\n' "$previous" > "$work/previous" || return 1
    fi
    if [[ "$action" != issue ]]; then
        cp -a -- "$state/current/acme/." "$work/acme/" || return 1
    fi
    [[ ! -L "$stage" ]] && mkdir -p -- "$stage" && chmod 700 -- "$stage" &&
        rm -f -- "$stage/fullchain.pem" "$stage/privkey.pem" || return 1
    ip_ssl_account_config "$home" "$work/acme" > "$pending/account.conf" || return 1
    scope=(--home "$home" --cert-home "$work/acme" --accountconf "$pending/account.conf")
    # acme.sh saves destinations in single quotes. A fixed private working
    # directory makes relative install paths safe even with a quoted parent.
    cd -- "$state" || return 1
    if [[ "$action" == issue ]]; then
        [[ -z "$ipv6" ]] || domains+=(-d "$ipv6")
        if ! "$acme" --issue "${scope[@]}" "${domains[@]}" --keylength ec-256 --standalone "${IP_SSL_LISTEN_ARGS[@]}" \
            --server letsencrypt --certificate-profile shortlived --days 6 --httpport "$port" --force; then
            msg 'IP certificate issuance failed. Check external port 80 on each selected address.' \
                'IP 证书申请失败，请检查所选地址的外部 80 端口' >&2
            return 1
        fi
    else
        rc=0
        local -a force=()
        [[ "$action" != renew-force ]] || force=(--force)
        "$acme" --renew "${scope[@]}" -d "$ipv4" --ecc "${force[@]}" || rc=$?
        # acme.sh uses 2 when a certificate is not due for renewal.
        if ((rc == 2)); then return 0; fi
        ((rc == 0)) || return "$rc"
    fi
    # A renewal may already have copied to staging. Require both outputs from
    # this explicit install so an incomplete copy cannot reuse an older file.
    rm -f -- "$stage/fullchain.pem" "$stage/privkey.pem" || return 1
    if ! "$acme" --installcert "${scope[@]}" --ecc -d "$ipv4" --key-file staging/privkey.pem \
        --fullchain-file staging/fullchain.pem --reloadcmd ""; then
        msg 'Could not stage the IP certificate and key.' '无法暂存 IP 证书和私钥' >&2
        return 1
    fi
    if ! ip_ssl_validate_pair "$stage/fullchain.pem" "$stage/privkey.pem" "$ipv4" "$ipv6"; then
        msg 'Staged IP certificate failed SAN, validity or private-key checks.' \
            '暂存的 IP 证书未通过 SAN、有效期或私钥检查' >&2
        return 1
    fi
    cp -- "$stage/privkey.pem" "$work/privkey.pem" &&
        cp -- "$stage/fullchain.pem" "$work/fullchain.pem" &&
        chmod 600 -- "$work/privkey.pem" && chmod 644 -- "$work/fullchain.pem" &&
        printf 'managed_acme=%q\nmanaged_ipv4=%q\nmanaged_ipv6=%q\nmanaged_reload=%q\n' "$acme" "$ipv4" "$ipv6" "$reload" > "$work/config" &&
        touch "$work/reload-pending" || return 1
    if [[ "$action" == issue ]]; then ip_ssl_schedule "$state" "$home" || return 1; fi
    ip_ssl_aliases "$dir" &&
        ip_ssl_link "$state" "$gen" "$state/current" || return 1
    ip_ssl_reload "$work" "$reload"
)

ip_ssl_scheduled() (
    local dir="$1" state="$1/.xui-ip-ssl" action="${2:-renew}"
    local managed_acme managed_ipv4 managed_ipv6 managed_reload
    ip_ssl_lock "$dir" && ip_ssl_recover "$dir" || return 1
    [[ -f "$state/current/config" ]] || return 0
    # This file is generated with Bash quoting under the private state directory.
    # shellcheck disable=SC1091
    source "$state/current/config" || return 1
    if [[ -f "$state/current/reload-pending" ]]; then ip_ssl_reload "$state/current" "$managed_reload"; fi
    ip_ssl_transaction "$action" "$managed_acme" "$managed_ipv4" "$managed_ipv6" '' "$dir" "$managed_reload"
)

ip_ssl_revoke_managed() (
    local dir="$1" state="$1/.xui-ip-ssl" managed_acme managed_ipv4 gen account
    ip_ssl_lock "$dir" && ip_ssl_recover "$dir" || return 1
    [[ -f "$state/current/config" ]] || return 1
    # shellcheck disable=SC1091
    source "$state/current/config" || return 1
    account=$(mktemp "$state/.account.XXXXXX") || return 1
    trap 'rm -f -- "$account"' EXIT
    ip_ssl_account_config "${managed_acme%/*}" "$state/current/acme" > "$account" || return 1
    "$managed_acme" --revoke --home "${managed_acme%/*}" --cert-home "$state/current/acme" --accountconf "$account" -d "$managed_ipv4" --ecc ||
        msg 'CA revocation failed. Removing local renewal state and files.' \
            '向 CA 吊销证书失败，将删除本地的续期记录和文件' >&2
    # Keep the lock inode and inert scheduled runner for later issuance.
    rm -f -- "$state/current" "$dir/fullchain.pem" "$dir/privkey.pem" || return 1
    for gen in "$state"/gen.*; do rm -rf -- "$gen" || return 1; done
)

ip_ssl_write_runner() {
    local state="$1" temp
    temp=$(mktemp "$state/.runner.XXXXXX") || return 1
    if {
        printf '#!/bin/bash\n# x-ui managed IP certificate deployment v1\n'
        # The OpenRC service commands live in /sbin on Alpine.
        # shellcheck disable=SC2016
        printf 'export PATH="${PATH:+$PATH:}/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"\n'
        # shellcheck disable=SC2154
        printf 'language=%s\n' "$language"
        declare -f L msg ip_ssl_ipv4 ip_ssl_shell_quote ip_ssl_link ip_ssl_lock ip_ssl_legacy_busy \
            ip_ssl_retire_legacy ip_ssl_recover ip_ssl_aliases ip_ssl_validate_pair ip_ssl_reload \
            ip_ssl_schedule ip_ssl_account_config ip_ssl_legacy_home ip_ssl_transaction ip_ssl_scheduled
        # shellcheck disable=SC2016
        printf '\nip_ssl_scheduled "$(cd -- "$(dirname -- "$0")/.." && pwd -P)"\n'
    } > "$temp" && chmod 700 -- "$temp" && mv -Tf -- "$temp" "$state/renew-v1"; then
        return 0
    fi
    rm -f -- "$temp" || msg "Could not remove incomplete renewal helper $temp" "无法删除不完整的续期脚本 $temp" >&2
    return 1
}

ip_ssl_issue_and_install() (
    local acme="$1" ipv4="$2" ipv6="$3" port="$4" dir="$5" reload="$6"
    if ! ip_ssl_ipv4 "$ipv4" || { [[ -n "$ipv6" ]] && ! ip_ssl_public_ipv6 "$ipv6"; }; then
        msg 'Invalid IP certificate identifier; no ACME request was sent.' 'IP 证书的地址无效，没有提交 ACME 申请' >&2
        return 1
    fi
    [[ "$port" =~ ^[0-9]{1,5}$ ]] && ((10#$port >= 1 && 10#$port <= 65535)) || return 1
    [[ "$acme" == /* && "$acme" != *[$'\n\r']* && "$dir" == /* && "$dir" != *[$'\n\r%']* ]] || return 1
    command -v crontab >/dev/null || { msg 'IP certificate renewal requires crontab.' 'IP 证书自动续期需要 crontab' >&2; return 1; }
    ip_ssl_lock "$dir" && dir=$(cd -- "$dir" && pwd -P) && acme=$(readlink -f -- "$acme") &&
        ip_ssl_recover "$dir" || return 1
    ip_ssl_prepare_listener "$acme" "$port" "$ipv6" &&
        ip_ssl_write_runner "$dir/.xui-ip-ssl" &&
        ip_ssl_transaction issue "$acme" "$ipv4" "$ipv6" "$port" "$dir" "$reload"
)
# END GENERATED IP SSL HELPERS
is_ip() {
    is_ipv4 "$1" || is_ipv6 "$1"
}
is_domain() {
    [[ "$1" =~ ^([A-Za-z0-9](-*[A-Za-z0-9])*\.)+(xn--[a-z0-9]{2,}|[A-Za-z]{2,})$ ]] && return 0 || return 1
}

# acme.sh's standalone server binds IPv4 by default; --listen-v6 makes it
# v6-only, which breaks HTTP-01 validation when the domain's A record points
# at this host's IPv4 (#4994). Only force IPv6 when the host has no global
# IPv4 address at all.
acme_listen_flag() {
    if ip -4 addr show scope global 2> /dev/null | grep -q "inet "; then
        echo ""
    else
        echo "--listen-v6"
    fi
}

# Port helpers
is_port_in_use() {
    local port="$1"
    if command -v ss > /dev/null 2>&1; then
        ss -ltn 2> /dev/null | awk -v p=":${port}$" '$4 ~ p {found = 1} END {exit !found}'
        return
    fi
    if command -v netstat > /dev/null 2>&1; then
        netstat -lnt 2> /dev/null | awk -v p=":${port}$" '$4 ~ p {found = 1} END {exit !found}'
        return
    fi
    if command -v lsof > /dev/null 2>&1; then
        lsof -nP -iTCP:${port} -sTCP:LISTEN > /dev/null 2>&1 && return 0
    fi
    return 1
}

normalize_panel_port() {
    local port="$1"
    [[ "$port" =~ ^[0-9]+$ ]] || return 1
    # Strip leading zeros before bounding the length and doing arithmetic:
    # Bash and the Go flag parser otherwise interpret leading zeros as octal.
    port="${port#"${port%%[!0]*}"}"
    [[ -n "$port" && ${#port} -le 5 ]] || return 1
    ((10#$port <= 65535)) || return 1
    printf '%s\n' "$port"
}

# Print only the selected decimal port to stdout; prompts/notices use stderr.
select_panel_port() {
    local confirm=n port attempt
    if [[ "$NONINTERACTIVE" == 1 ]]; then
        [[ -z "${XUI_PANEL_PORT+x}" ]] || confirm=y
    else
        while true; do
            if ! IFS= read -rp "$(L "Would you like to customize the Panel Port settings? (If not, a random port will be applied) [y/N]: " \
                "是否自定义面板端口？（否则使用随机端口）[y/N]：")" confirm; then
                msg 'Cannot read the panel port confirmation; aborting.' '无法读取端口选择，已中止' >&2
                return 1
            fi
            confirm="${confirm#"${confirm%%[![:space:]]*}"}"
            confirm="${confirm%"${confirm##*[![:space:]]}"}"
            case "${confirm,,}" in
                y | yes) break ;;
                n | no | '') confirm=n; break ;;
                *) msg 'Please answer yes or no (Enter defaults to No).' '请输入 y 或 n，直接回车表示否' >&2 ;;
            esac
        done
    fi

    if [[ "$confirm" == n ]]; then
        for ((attempt = 0; attempt < 100; attempt++)); do
            if ! port=$(shuf -i 1024-62000 -n 1); then
                msg 'Failed to generate a random panel port.' '无法生成随机端口' >&2
                return 1
            fi
            if port=$(normalize_panel_port "$port") && ! is_port_in_use "$port"; then
                msg "Generated random port: $port" "随机端口：$port" >&2
                printf '%s\n' "$port"
                return 0
            fi
        done
        msg 'Could not find an available random panel port; aborting.' '找不到可用的随机端口，已中止' >&2
        return 1
    fi

    while true; do
        if [[ "$NONINTERACTIVE" == 1 ]]; then
            port="$XUI_PANEL_PORT"
        elif ! read -rp "$(L 'Please set up the panel port: ' '请设置面板端口：')" port; then
            msg 'Cannot read the custom panel port; aborting.' '无法读取自定义端口，已中止' >&2
            return 1
        fi
        if ! port=$(normalize_panel_port "$port"); then
            msg 'Invalid port. Enter a number between 1 and 65535.' '端口无效，请输入 1 到 65535 之间的数字' >&2
        elif is_port_in_use "$port"; then
            msg "Port $port is already in use. Choose another panel port." "端口 $port 已被占用，请选择其他端口" >&2
        else
            msg "Your Panel Port is: $port" "面板端口：$port" >&2
            printf '%s\n' "$port"
            return 0
        fi
        [[ "$NONINTERACTIVE" != 1 ]] || return 1
    done
}

install_base() {
    case "${release}" in
        ubuntu | debian | armbian)
            apt-get update && apt-get install -y -q curl tar tzdata socat ca-certificates openssl &&
                apt-get install -y -q --no-install-recommends cron
            ;;
        fedora | amzn | virtuozzo | rhel | almalinux | rocky | ol)
            dnf makecache -y && dnf install -y -q cronie curl tar tzdata socat ca-certificates openssl
            ;;
        centos)
            if [[ "${VERSION_ID}" =~ ^7 ]]; then
                yum makecache -y && yum install -y cronie curl tar tzdata socat ca-certificates openssl
            else
                dnf makecache -y && dnf install -y -q cronie curl tar tzdata socat ca-certificates openssl
            fi
            ;;
        arch | manjaro | parch)
            pacman -Sy --noconfirm cronie curl tar tzdata socat ca-certificates openssl
            ;;
        opensuse-tumbleweed | opensuse-leap)
            zypper refresh && zypper -q install -y cron curl tar timezone socat ca-certificates openssl
            ;;
        alpine)
            apk update && apk add dcron curl tar tzdata socat ca-certificates openssl flock
            ;;
        *)
            apt-get update && apt-get install -y -q cron curl tar tzdata socat ca-certificates openssl
            ;;
    esac
}

gen_random_string() {
    local length="$1"
    openssl rand -base64 $((length * 2)) \
        | tr -dc 'a-zA-Z0-9' \
        | head -c "$length"
}

# prompt_or_default VARNAME "prompt text" "default" [ENV_NAME]
# Interactive: read into VARNAME. Non-interactive: VARNAME = ${ENV_NAME:-default}.
# ENV_NAME defaults to VARNAME when omitted. Keeps every interactive prompt
# string byte-for-byte identical to the original `read -rp`.
prompt_or_default() {
    local __var="$1" __prompt="$2" __default="$3" __env="${4:-$1}"
    if [[ "$NONINTERACTIVE" == "1" ]]; then
        printf -v "$__var" '%s' "${!__env:-$__default}"
    else
        # shellcheck disable=SC2229
        read -rp "$__prompt" "$__var"
    fi
}

# write_install_result <user> <pass> <port> <webpath> <scheme> <host> <token> <dbtype>
# Persists a parseable, root-only credentials file consumed by cloud-init/MOTD.
# Values are written with printf '%q' so a pinned password/username containing
# spaces, quotes, $(...) or backticks is shell-escaped and the file stays safely
# source-able (consumers do '. install-result.env'). For the alphanumeric random
# values gen_random_string emits, %q is a no-op. This is a DIFFERENT file from the
# Postgres env file (/etc/default/x-ui).
write_install_result() {
    local u="$1" p="$2" port="$3" wbp="$4" scheme="$5" host="$6" token="$7" dbtype="$8"
    local result_file="/etc/x-ui/install-result.env"
    local url_host="${host:-SERVER_IP_UNKNOWN}"
    install -d -m 700 /etc/x-ui 2> /dev/null
    local prev_umask
    prev_umask=$(umask)
    umask 077
    if ! {
        printf 'XUI_USERNAME=%q\n' "$u"
        printf 'XUI_PASSWORD=%q\n' "$p"
        printf 'XUI_PANEL_PORT=%q\n' "$port"
        printf 'XUI_WEB_BASE_PATH=%q\n' "$wbp"
        printf 'XUI_ACCESS_URL=%q\n' "${scheme}://${url_host}:${port}/${wbp}"
        printf 'XUI_API_TOKEN=%q\n' "$token"
        printf 'XUI_DB_TYPE=%q\n' "$dbtype"
    } > "$result_file"; then
        umask "$prev_umask"
        msg "${yellow}Warning: failed to write ${result_file}.${plain}" \
            "${yellow}警告：无法写入 ${result_file}${plain}" >&2
        return 1
    fi
    umask "$prev_umask"
    chmod 600 "$result_file" 2> /dev/null
    chown root:root "$result_file" 2> /dev/null || true
    msg "${green}Install result written to ${result_file} (mode 600).${plain}" \
        "${green}安装结果已写入 ${result_file}（权限 600）${plain}"
}

# RHEL-family initdb writes pg_hba.conf host rules with ident auth, which
# compares the OS username against the Postgres role and always rejects the
# randomly generated panel role over TCP (#5806). Prepend password-auth rules
# scoped to the panel database; first match wins, and md5 also accepts
# scram-sha-256-stored verifiers, so this works on every supported distro.
pg_ensure_hba_password_auth() {
    local pg_db="$1"
    local hba_file
    hba_file=$(sudo -u postgres psql -tAc 'SHOW hba_file' 2> /dev/null | tr -d '[:space:]')
    [[ -n "${hba_file}" && -f "${hba_file}" ]] || return 0
    grep -Eq "^host[[:space:]]+${pg_db}[[:space:]]" "${hba_file}" && return 0
    local tmp
    tmp=$(mktemp) || return 1
    {
        echo "# Added by 3x-ui: allow password logins for the panel database."
        echo "host    ${pg_db}    all    127.0.0.1/32    md5"
        echo "host    ${pg_db}    all    ::1/128         md5"
        cat "${hba_file}"
    } > "${tmp}" || {
        rm -f "${tmp}"
        return 1
    }
    cat "${tmp}" > "${hba_file}" || {
        rm -f "${tmp}"
        return 1
    }
    rm -f "${tmp}"
    sudo -u postgres psql -tAc 'SELECT pg_reload_conf()' > /dev/null 2>&1 || true
}

# New installs get this PostgreSQL major from the official PGDG repository; distros or
# CPU architectures PGDG does not build for fall back to the distribution's own package.
PG_TARGET_MAJOR=18

pg_has_debian_cluster() {
    command -v pg_lsclusters > /dev/null 2>&1 && [[ -n "$(pg_lsclusters -h 2> /dev/null)" ]]
}

# Installs postgresql-${PG_TARGET_MAJOR} from apt.postgresql.org. On failure it removes the
# repository it added, so an unsupported release cannot break later `apt-get update` runs.
pg_apt_install_pgdg_server() {
    local list added_lists=()
    for list in /etc/apt/sources.list.d/pgdg.list /etc/apt/sources.list.d/pgdg.sources; do
        [[ -e "${list}" ]] || added_lists+=("${list}")
    done
    if apt-get install -y -q postgresql-common ca-certificates gnupg >&2 \
        && /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y >&2 \
        && apt-get install -y -q "postgresql-${PG_TARGET_MAJOR}" >&2; then
        return 0
    fi
    for list in "${added_lists[@]}"; do
        rm -f "${list}"
    done
    apt-get update >&2 || true
    msg "${yellow}PostgreSQL ${PG_TARGET_MAJOR} is not available for this system; installing the distribution's PostgreSQL instead.${plain}" \
        "${yellow}当前系统没有 PostgreSQL ${PG_TARGET_MAJOR}，改为安装系统自带的版本${plain}" >&2
    return 1
}

# Installs postgresql${PG_TARGET_MAJOR}-server from the PGDG yum repository (EL 8+ only); on
# failure it undoes the repository and module changes it made. The caller runs initdb.
pg_el_install_pgdg_server() {
    local elver
    elver=$(rpm -E %rhel 2> /dev/null)
    [[ "${elver}" =~ ^[0-9]+$ && "${elver}" -ge 8 ]] && command -v dnf > /dev/null 2>&1 || return 1
    [[ -f /var/lib/pgsql/data/PG_VERSION ]] && return 1
    local added_repo=false
    if ! rpm -q pgdg-redhat-repo > /dev/null 2>&1; then
        if dnf install -y -q "https://download.postgresql.org/pub/repos/yum/reporpms/EL-${elver}-$(uname -m)/pgdg-redhat-repo-latest.noarch.rpm" >&2; then
            added_repo=true
            dnf -qy module disable postgresql > /dev/null 2>&1 || true
        fi
    fi
    if rpm -q pgdg-redhat-repo > /dev/null 2>&1 \
        && dnf install -y -q "postgresql${PG_TARGET_MAJOR}-server" "postgresql${PG_TARGET_MAJOR}-contrib" >&2; then
        return 0
    fi
    if [[ "${added_repo}" == "true" ]]; then
        dnf -qy module reset postgresql > /dev/null 2>&1 || true
        dnf remove -y -q pgdg-redhat-repo >&2 || true
    fi
    msg "${yellow}PostgreSQL ${PG_TARGET_MAJOR} is not available for this system; installing the distribution's PostgreSQL instead.${plain}" \
        "${yellow}当前系统没有 PostgreSQL ${PG_TARGET_MAJOR}，改为安装系统自带的版本${plain}" >&2
    return 1
}

install_postgres_local() {
    local pg_user pg_pass
    pg_pass=$(gen_random_string 24)
    local pg_db="xui"
    local pg_host="127.0.0.1"
    local pg_port="5432"

    local pg_service="postgresql"
    case "${release}" in
        ubuntu | debian | armbian)
            apt-get update >&2 || return 1
            if pg_has_debian_cluster || ! pg_apt_install_pgdg_server; then
                apt-get install -y -q postgresql >&2 || return 1
            fi
            ;;
        fedora | amzn | virtuozzo | rhel | almalinux | rocky | ol | centos)
            if [[ "${release}" != "fedora" && "${release}" != "amzn" ]] && pg_el_install_pgdg_server; then
                pg_service="postgresql-${PG_TARGET_MAJOR}"
                [[ -f "/var/lib/pgsql/${PG_TARGET_MAJOR}/data/PG_VERSION" ]] \
                    || "/usr/pgsql-${PG_TARGET_MAJOR}/bin/postgresql-${PG_TARGET_MAJOR}-setup" initdb >&2 || return 1
            else
                if [[ "${release}" == "centos" && "${VERSION_ID}" =~ ^7 ]]; then
                    yum install -y postgresql-server postgresql-contrib >&2 || return 1
                else
                    dnf install -y -q postgresql-server postgresql-contrib >&2 || return 1
                fi
                [[ -d /var/lib/pgsql/data && -f /var/lib/pgsql/data/PG_VERSION ]] || postgresql-setup --initdb >&2 || return 1
            fi
            ;;
        arch | manjaro | parch)
            pacman -Sy --noconfirm postgresql >&2 || return 1
            if [[ ! -f /var/lib/postgres/data/PG_VERSION ]]; then
                sudo -u postgres initdb -D /var/lib/postgres/data >&2 || return 1
            fi
            ;;
        opensuse-tumbleweed | opensuse-leap)
            zypper -q install -y postgresql-server postgresql-contrib >&2 || return 1
            if [[ ! -f /var/lib/pgsql/data/PG_VERSION ]]; then
                install -d -o postgres -g postgres -m 700 /var/lib/pgsql/data >&2 || return 1
                su - postgres -c "initdb -D /var/lib/pgsql/data" >&2 || return 1
            fi
            ;;
        alpine)
            apk add --no-cache postgresql postgresql-contrib >&2 || return 1
            if [[ ! -f /var/lib/postgresql/data/PG_VERSION ]]; then
                /etc/init.d/postgresql setup >&2 || return 1
            fi
            rc-update add postgresql default >&2 2> /dev/null || true
            rc-service postgresql start >&2 || return 1
            ;;
        *)
            msg "${red}Unsupported distro for automatic PostgreSQL install: ${release}${plain}" \
                "${red}不支持在 ${release} 上自动安装 PostgreSQL${plain}" >&2
            return 1
            ;;
    esac

    if [[ "${release}" != "alpine" ]]; then
        systemctl enable --now "${pg_service}" >&2 || return 1
    fi

    # Wait briefly for the server to accept connections.
    local i
    for i in 1 2 3 4 5; do
        sudo -u postgres psql -tAc 'SELECT 1' > /dev/null 2>&1 && break
        sleep 1
    done

    local existing_owner=""
    existing_owner=$(sudo -u postgres psql -tAc \
        "SELECT pg_catalog.pg_get_userbyid(datdba) FROM pg_database WHERE datname='${pg_db}'" 2> /dev/null \
        | tr -d '[:space:]')
    if [[ -n "${existing_owner}" && "${existing_owner}" != "postgres" ]]; then
        pg_user="${existing_owner}"
    else
        pg_user=$(gen_random_string 8)
    fi

    # Idempotent role/db creation. Identifiers are double-quoted because a
    # random username may start with a digit, which Postgres rejects unquoted.
    sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='${pg_user}'" 2> /dev/null \
        | grep -q 1 \
        || sudo -u postgres psql -c "CREATE USER \"${pg_user}\" WITH PASSWORD '${pg_pass}';" >&2 || return 1

    sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='${pg_db}'" 2> /dev/null \
        | grep -q 1 \
        || sudo -u postgres psql -c "CREATE DATABASE \"${pg_db}\" OWNER \"${pg_user}\";" >&2 || return 1

    sudo -u postgres psql -c "ALTER USER \"${pg_user}\" WITH PASSWORD '${pg_pass}';" >&2 || return 1

    pg_ensure_hba_password_auth "${pg_db}" \
        || msg "${yellow}Warning: could not update pg_hba.conf; PostgreSQL may reject the panel's TCP login (ident auth).${plain}" \
            "${yellow}警告：无法更新 pg_hba.conf，PostgreSQL 可能拒绝面板的 TCP 登录（ident 认证）${plain}" >&2

    local pg_pass_enc
    pg_pass_enc=$(printf '%s' "${pg_pass}" | sed -e 's/%/%25/g' -e 's/:/%3A/g' -e 's/@/%40/g' -e 's|/|%2F|g' -e 's/?/%3F/g' -e 's/#/%23/g')

    if [[ -n "${PG_CRED_FILE:-}" ]]; then
        local prev_umask
        prev_umask=$(umask)
        umask 077
        if ! cat > "${PG_CRED_FILE}" << EOF; then
PG_USER=${pg_user}
PG_PASS=${pg_pass}
PG_HOST=${pg_host}
PG_PORT=${pg_port}
PG_DB=${pg_db}
EOF
            umask "${prev_umask}"
            msg "${red}Failed to write PostgreSQL credentials to ${PG_CRED_FILE}${plain}" \
                "${red}无法将 PostgreSQL 凭据写入 ${PG_CRED_FILE}${plain}" >&2
            return 1
        fi
        umask "${prev_umask}"
    fi

    echo "postgres://${pg_user}:${pg_pass_enc}@${pg_host}:${pg_port}/${pg_db}?sslmode=disable"
    return 0
}

ensure_pg_client() {
    if command -v pg_dump > /dev/null 2>&1 && command -v pg_restore > /dev/null 2>&1; then
        return 0
    fi
    msg "${yellow}Installing PostgreSQL client tools (pg_dump/pg_restore) for in-panel backup...${plain}" \
        "${yellow}正在安装 PostgreSQL 客户端工具（pg_dump/pg_restore），用于面板内的备份…${plain}" >&2
    case "${release}" in
        ubuntu | debian | armbian)
            apt-get update >&2 && apt-get install -y -q postgresql-client >&2 || return 1
            ;;
        fedora | amzn | virtuozzo | rhel | almalinux | rocky | ol)
            dnf install -y -q postgresql >&2 || return 1
            ;;
        centos)
            if [[ "${VERSION_ID}" =~ ^7 ]]; then
                yum install -y postgresql >&2 || return 1
            else
                dnf install -y -q postgresql >&2 || return 1
            fi
            ;;
        arch | manjaro | parch)
            pacman -Sy --noconfirm postgresql >&2 || return 1
            ;;
        opensuse-tumbleweed | opensuse-leap)
            zypper -q install -y postgresql >&2 || return 1
            ;;
        alpine)
            apk add --no-cache postgresql-client >&2 || return 1
            ;;
        *)
            return 1
            ;;
    esac
    command -v pg_dump > /dev/null 2>&1 && command -v pg_restore > /dev/null 2>&1
}

install_acme() {
    msg "${green}Installing acme.sh for SSL certificate management...${plain}" \
        "${green}正在安装 acme.sh，用于管理 SSL 证书…${plain}"
    cd ~ || return 1
    curl -s https://get.acme.sh | sh > /dev/null 2>&1
    if [ $? -ne 0 ]; then
        msg "${red}Failed to install acme.sh${plain}" "${red}acme.sh 安装失败${plain}"
        return 1
    else
        msg "${green}acme.sh installed successfully${plain}" "${green}acme.sh 安装完成${plain}"
    fi
    return 0
}

setup_ssl_certificate() {
    local domain="$1"
    local server_ip="$2"
    local existing_port="$3"
    local existing_webBasePath="$4"

    msg "${green}Setting up SSL certificate...${plain}" "${green}正在设置 SSL 证书…${plain}"

    # Check if acme.sh is installed
    if ! command -v ~/.acme.sh/acme.sh &> /dev/null; then
        install_acme
        if [ $? -ne 0 ]; then
            msg "${yellow}Failed to install acme.sh, skipping SSL setup${plain}" \
                "${yellow}acme.sh 安装失败，已跳过 SSL 设置${plain}"
            return 1
        fi
    fi

    # Create certificate directory
    local certPath="/root/cert/${domain}"
    mkdir -p "$certPath"

    # Issue certificate
    msg "${green}Issuing SSL certificate for ${domain}...${plain}" "${green}正在为 ${domain} 申请 SSL 证书…${plain}"
    msg "${yellow}Note: Port 80 must be open and accessible from the internet${plain}" \
        "${yellow}注意：80 端口必须开放，并能从公网访问${plain}"

    ~/.acme.sh/acme.sh --set-default-ca --server letsencrypt --force > /dev/null 2>&1
    ~/.acme.sh/acme.sh --issue -d ${domain} $(acme_listen_flag) --standalone --httpport 80 --force

    if [ $? -ne 0 ]; then
        msg "${yellow}Failed to issue certificate for ${domain}${plain}" "${yellow}${domain} 的证书申请失败${plain}"
        msg "${yellow}Please ensure port 80 is open and try again later with: normx${plain}" \
            "${yellow}请确认 80 端口已开放，稍后运行 normx 重试${plain}"
        rm -rf ~/.acme.sh/${domain} ~/.acme.sh/${domain}_ecc 2> /dev/null
        rm -rf "$certPath" 2> /dev/null
        return 1
    fi

    # Install certificate
    ~/.acme.sh/acme.sh --installcert --force -d ${domain} \
        --key-file /root/cert/${domain}/privkey.pem \
        --fullchain-file /root/cert/${domain}/fullchain.pem \
        --reloadcmd "systemctl restart x-ui" > /dev/null 2>&1

    if [ $? -ne 0 ]; then
        msg "${yellow}Failed to install certificate${plain}" "${yellow}证书安装失败${plain}"
        return 1
    fi

    # Enable auto-renew
    ~/.acme.sh/acme.sh --upgrade --auto-upgrade > /dev/null 2>&1
    # Secure permissions: private key readable only by owner
    chmod 600 $certPath/privkey.pem 2> /dev/null
    chmod 644 $certPath/fullchain.pem 2> /dev/null

    # Set certificate for panel
    local webCertFile="/root/cert/${domain}/fullchain.pem"
    local webKeyFile="/root/cert/${domain}/privkey.pem"

    if [[ -f "$webCertFile" && -f "$webKeyFile" ]]; then
        ${xui_folder}/x-ui cert -webCert "$webCertFile" -webCertKey "$webKeyFile" > /dev/null 2>&1
        msg "${green}SSL certificate installed and configured successfully!${plain}" \
            "${green}SSL 证书已安装并配置完成${plain}"
        return 0
    else
        msg "${yellow}Certificate files not found${plain}" "${yellow}找不到证书文件${plain}"
        return 1
    fi
}

# Issue Let's Encrypt IP certificate with shortlived profile (~6 days validity)
# Requires acme.sh and port 80 open for HTTP-01 challenge
setup_ip_certificate() {
    local ipv4="$1"
    local ipv6="${2:-}"
    local certDir="${3:-/root/cert/ip}"
    if ! ip_ssl_ipv4 "$ipv4" || { [[ -n "$ipv6" ]] && ! ip_ssl_public_ipv6 "$ipv6"; }; then
        msg 'Invalid IP certificate identifier.' 'IP 证书的地址无效' >&2
        return 1
    fi

    msg "${green}Setting up Let's Encrypt IP certificate (shortlived profile)...${plain}" \
        "${green}正在设置 Let's Encrypt IP 证书（shortlived 配置）…${plain}"
    msg "${yellow}Note: IP certificates are valid for ~6 days and will auto-renew.${plain}" \
        "${yellow}注意：IP 证书有效期约 6 天，会自动续期${plain}"
    msg "${yellow}Default listener is port 80. If you choose another port, ensure external port 80 forwards to it.${plain}" \
        "${yellow}默认使用 80 端口。如使用其他端口，请将外部 80 端口转发到该端口${plain}"

    # Check for acme.sh
    if ! command -v ~/.acme.sh/acme.sh &> /dev/null; then
        install_acme
        if [ $? -ne 0 ]; then
            msg "${red}Failed to install acme.sh${plain}" "${red}acme.sh 安装失败${plain}"
            return 1
        fi
    fi

    local reloadCmd="systemctl restart x-ui 2>/dev/null || rc-service x-ui restart 2>/dev/null"

    # Choose port for HTTP-01 listener (default 80, prompt override)
    local WebPort=""
    prompt_or_default WebPort "$(L "Port to use for ACME HTTP-01 listener (default 80): " \
        "ACME HTTP-01 验证使用的端口（默认 80）：")" "80" XUI_ACME_HTTP_PORT
    WebPort="${WebPort:-80}"
    if ! [[ "${WebPort}" =~ ^[0-9]+$ ]] || ((WebPort < 1 || WebPort > 65535)); then
        msg "${red}Invalid port provided. Falling back to 80.${plain}" "${red}端口无效，改用 80${plain}"
        WebPort=80
    fi
    msg "${green}Using port ${WebPort} for standalone validation.${plain}" \
        "${green}使用端口 ${WebPort} 进行验证${plain}"
    if [[ "${WebPort}" -ne 80 ]]; then
        msg "${yellow}Reminder: Let's Encrypt still connects on port 80; forward external port 80 to ${WebPort}.${plain}" \
            "${yellow}注意：Let's Encrypt 仍会访问 80 端口，请将外部 80 端口转发到 ${WebPort}${plain}"
    fi

    # Ensure chosen port is available
    while true; do
        if is_port_in_use "${WebPort}"; then
            msg "${yellow}Port ${WebPort} is in use.${plain}" "${yellow}端口 ${WebPort} 已被占用${plain}"

            local alt_port=""
            if [[ "$NONINTERACTIVE" == "1" ]]; then
                msg "${red}Port ${WebPort} is busy; cannot proceed in non-interactive mode.${plain}" \
                    "${red}端口 ${WebPort} 被占用，非交互模式下无法继续${plain}"
                return 1
            fi
            read -rp "$(L "Enter another port for acme.sh standalone listener (leave empty to abort): " \
                "请输入 acme.sh 使用的其他端口（留空则取消）：")" alt_port
            alt_port="${alt_port// /}"
            if [[ -z "${alt_port}" ]]; then
                msg "${red}Port ${WebPort} is busy; cannot proceed.${plain}" \
                    "${red}端口 ${WebPort} 被占用，无法继续${plain}"
                return 1
            fi
            if ! [[ "${alt_port}" =~ ^[0-9]+$ ]] || ((alt_port < 1 || alt_port > 65535)); then
                msg "${red}Invalid port provided.${plain}" "${red}端口无效${plain}"
                return 1
            fi
            WebPort="${alt_port}"
            continue
        else
            msg "${green}Port ${WebPort} is free and ready for standalone validation.${plain}" \
                "${green}端口 ${WebPort} 空闲，可用于验证${plain}"
            break
        fi
    done

    ip_ssl_enable_openrc_cron "$release" || return 1
    if [[ -n "${XUI_ACME_EMAIL:-}" ]]; then
        ~/.acme.sh/acme.sh --register-account --server letsencrypt -m "${XUI_ACME_EMAIL}" \
            || msg "${yellow}Could not register ${XUI_ACME_EMAIL} with Let's Encrypt; continuing without it.${plain}" \
                "${yellow}无法向 Let's Encrypt 登记 ${XUI_ACME_EMAIL}，将不使用邮箱继续${plain}"
    fi
    if ! ip_ssl_issue_and_install "$HOME/.acme.sh/acme.sh" "$ipv4" "$ipv6" "$WebPort" "$certDir" "$reloadCmd"; then
        return 1
    fi
    msg "${green}Certificate files installed and verified successfully${plain}" \
        "${green}证书文件已安装并通过验证${plain}"
    ~/.acme.sh/acme.sh --upgrade --auto-upgrade > /dev/null 2>&1

    # Configure panel to use the certificate
    msg "${green}Setting certificate paths for the panel...${plain}" "${green}正在设置面板的证书路径…${plain}"
    panel_cli cert -webCert "${certDir}/fullchain.pem" -webCertKey "${certDir}/privkey.pem"

    if [ $? -ne 0 ]; then
        msg "${yellow}Warning: Could not set certificate paths automatically${plain}" \
            "${yellow}警告：无法自动设置证书路径${plain}"
        msg "${yellow}Certificate files are at:${plain}" "${yellow}证书文件位于：${plain}"
        msg "  Cert: ${certDir}/fullchain.pem" "  证书：${certDir}/fullchain.pem"
        msg "  Key:  ${certDir}/privkey.pem" "  私钥：${certDir}/privkey.pem"
    else
        msg "${green}Certificate paths configured successfully${plain}" "${green}证书路径已设置${plain}"
    fi

    msg "${green}IP certificate installed and configured successfully!${plain}" \
        "${green}IP 证书已安装并配置完成${plain}"
    msg "${green}Certificate valid for ~6 days, auto-renews via the Normx IP certificate job.${plain}" \
        "${green}证书有效期约 6 天，由 Normx 的 IP 证书任务自动续期${plain}"
    return 0
}

# Comprehensive manual SSL certificate issuance via acme.sh
ssl_cert_issue() {
    local existing_webBasePath=$(panel_raw setting -show | grep 'webBasePath:' | awk -F': ' '{print $2}' | tr -d '[:space:]' | sed 's#^/##')
    local existing_port=$(panel_raw setting -show | grep 'port:' | awk -F': ' '{print $2}' | tr -d '[:space:]')

    # check for acme.sh first
    if ! command -v ~/.acme.sh/acme.sh &> /dev/null; then
        msg "acme.sh could not be found. Installing now..." "未安装 acme.sh，正在安装…"
        cd ~ || return 1
        curl -s https://get.acme.sh | sh
        if [ $? -ne 0 ]; then
            msg "${red}Failed to install acme.sh${plain}" "${red}acme.sh 安装失败${plain}"
            return 1
        else
            msg "${green}acme.sh installed successfully${plain}" "${green}acme.sh 安装完成${plain}"
        fi
    fi

    # get the domain here, and we need to verify it
    local domain=""
    if [[ "$NONINTERACTIVE" == "1" ]]; then
        domain="${XUI_DOMAIN// /}"
        if [[ -z "$domain" ]] || ! is_domain "$domain"; then
            msg "${red}XUI_SSL_MODE=domain requires a valid XUI_DOMAIN (got: '${XUI_DOMAIN:-}').${plain}" \
                "${red}XUI_SSL_MODE=domain 需要有效的 XUI_DOMAIN（当前为 '${XUI_DOMAIN:-}'）${plain}"
            return 1
        fi
    else
        while true; do
            read -rp "$(L "Please enter your domain name: " "请输入域名：")" domain
            domain="${domain// /}" # Trim whitespace

            if [[ -z "$domain" ]]; then
                msg "${red}Domain name cannot be empty. Please try again.${plain}" \
                    "${red}域名不能为空，请重新输入${plain}"
                continue
            fi

            if ! is_domain "$domain"; then
                msg "${red}Invalid domain format: ${domain}. Please enter a valid domain name.${plain}" \
                    "${red}域名格式不正确：${domain}，请重新输入${plain}"
                continue
            fi

            break
        done
    fi
    msg "${green}Your domain is: ${domain}, checking it...${plain}" "${green}域名：${domain}，正在检查…${plain}"
    SSL_ISSUED_DOMAIN="${domain}"

    # detect existing certificate and reuse it only if its files are actually
    # present and non-empty. acme.sh stores ECC certs under ${domain}_ecc and RSA
    # certs under ${domain}; a failed issuance can leave a domain entry in --list
    # with no usable cert files, which must not be reused (it produces a 0-byte
    # fullchain.pem). Broken partial state is cleaned up so issuance can proceed.
    local cert_exists=0
    if ~/.acme.sh/acme.sh --list 2> /dev/null | awk '{print $1}' | grep -Fxq "${domain}"; then
        local acmeCertDir=""
        if [[ -s ~/.acme.sh/${domain}_ecc/fullchain.cer && -s ~/.acme.sh/${domain}_ecc/${domain}.key ]]; then
            acmeCertDir=~/.acme.sh/${domain}_ecc
        elif [[ -s ~/.acme.sh/${domain}/fullchain.cer && -s ~/.acme.sh/${domain}/${domain}.key ]]; then
            acmeCertDir=~/.acme.sh/${domain}
        fi
        if [[ -n "${acmeCertDir}" ]]; then
            cert_exists=1
            local certInfo=$(~/.acme.sh/acme.sh --list 2> /dev/null | grep -F "${domain}")
            msg "${yellow}Existing certificate found for ${domain}, will reuse it.${plain}" \
                "${yellow}已有 ${domain} 的证书，将直接使用${plain}"
            [[ -n "${certInfo}" ]] && echo "$certInfo"
        else
            msg "${yellow}Found incomplete acme.sh state for ${domain} (no valid certificate files); cleaning it up and re-issuing.${plain}" \
                "${yellow}${domain} 的 acme.sh 记录不完整（没有有效的证书文件），将清理后重新申请${plain}"
            rm -rf ~/.acme.sh/${domain} ~/.acme.sh/${domain}_ecc
        fi
    fi
    if [[ ${cert_exists} -eq 0 ]]; then
        msg "${green}Your domain is ready for issuing certificates now...${plain}" \
            "${green}域名检查完成，准备申请证书…${plain}"
    fi

    # create a directory for the certificate
    certPath="/root/cert/${domain}"
    if [ ! -d "$certPath" ]; then
        mkdir -p "$certPath"
    else
        rm -rf "$certPath"
        mkdir -p "$certPath"
    fi

    # get the port number for the standalone server
    local WebPort=80
    prompt_or_default WebPort "$(L "Please choose which port to use (default is 80): " \
        "请选择使用的端口（默认 80）：")" "80" XUI_ACME_HTTP_PORT
    if [[ -z ${WebPort} ]]; then
        WebPort=80
    elif [[ ! ${WebPort} =~ ^[1-9][0-9]*$ || ${WebPort} -gt 65535 ]]; then
        msg "${yellow}Your input ${WebPort} is invalid, will use default port 80.${plain}" \
            "${yellow}端口 ${WebPort} 无效，改用默认端口 80${plain}"
        WebPort=80
    fi
    msg "${green}Will use port: ${WebPort} to issue certificates. Please make sure this port is open.${plain}" \
        "${green}将使用端口 ${WebPort} 申请证书，请确认该端口已开放${plain}"

    # Stop panel temporarily
    msg "${yellow}Stopping panel temporarily...${plain}" "${yellow}正在暂时停止面板…${plain}"
    systemctl stop x-ui 2> /dev/null || rc-service x-ui stop 2> /dev/null

    if [[ ${cert_exists} -eq 0 ]]; then
        # issue the certificate
        ~/.acme.sh/acme.sh --set-default-ca --server letsencrypt --force
        [[ -n "${XUI_ACME_EMAIL:-}" ]] && ~/.acme.sh/acme.sh --register-account -m "${XUI_ACME_EMAIL}" > /dev/null 2>&1
        ~/.acme.sh/acme.sh --issue -d ${domain} $(acme_listen_flag) --standalone --httpport ${WebPort} --force
        if [ $? -ne 0 ]; then
            msg "${red}Issuing certificate failed, please check logs.${plain}" \
                "${red}证书申请失败，请查看日志${plain}"
            rm -rf ~/.acme.sh/${domain} ~/.acme.sh/${domain}_ecc
            systemctl start x-ui 2> /dev/null || rc-service x-ui start 2> /dev/null
            return 1
        else
            msg "${green}Issuing certificate succeeded, installing certificates...${plain}" \
                "${green}证书申请成功，正在安装…${plain}"
        fi
    else
        msg "${green}Using existing certificate, installing certificates...${plain}" \
            "${green}使用已有证书，正在安装…${plain}"
    fi

    # Setup reload command
    reloadCmd="systemctl restart x-ui || rc-service x-ui restart"
    msg "${green}Default --reloadcmd for ACME is: ${yellow}systemctl restart x-ui || rc-service x-ui restart${plain}" \
        "${green}ACME 默认的 --reloadcmd：${yellow}systemctl restart x-ui || rc-service x-ui restart${plain}"
    msg "${green}This command will run on every certificate issue and renew.${plain}" \
        "${green}每次签发和续期证书后都会执行该命令${plain}"
    if [[ "$NONINTERACTIVE" == "1" ]]; then
        setReloadcmd="n"
    else
        read -rp "$(L "Would you like to modify --reloadcmd for ACME? (y/n): " \
            "是否修改 ACME 的 --reloadcmd？(y/n)：")" setReloadcmd
    fi
    if [[ "$setReloadcmd" == "y" || "$setReloadcmd" == "Y" ]]; then
        msg "\n${green}\t1.${plain} Preset: systemctl reload nginx ; systemctl restart x-ui" \
            "\n${green}\t1.${plain} 预设：systemctl reload nginx ; systemctl restart x-ui"
        msg "${green}\t2.${plain} Input your own command" "${green}\t2.${plain} 自行输入命令"
        msg "${green}\t0.${plain} Keep default reloadcmd" "${green}\t0.${plain} 保持默认命令"
        read -rp "$(L "Choose an option: " "请输入选项：")" choice
        case "$choice" in
            1)
                msg "${green}Reloadcmd is: systemctl reload nginx ; systemctl restart x-ui${plain}" \
                    "${green}已设置 reloadcmd：systemctl reload nginx ; systemctl restart x-ui${plain}"
                reloadCmd="systemctl reload nginx ; systemctl restart x-ui"
                ;;
            2)
                msg "${yellow}It's recommended to put x-ui restart at the end${plain}" \
                    "${yellow}建议将 x-ui restart 放在最后${plain}"
                read -rp "$(L "Please enter your custom reloadcmd: " "请输入自定义的 reloadcmd：")" reloadCmd
                msg "${green}Reloadcmd is: ${reloadCmd}${plain}" "${green}已设置 reloadcmd：${reloadCmd}${plain}"
                ;;
            *)
                msg "${green}Keeping default reloadcmd${plain}" "${green}保持默认的 reloadcmd${plain}"
                ;;
        esac
    fi

    # install the certificate
    local installOutput=""
    installOutput=$(~/.acme.sh/acme.sh --installcert --force -d ${domain} \
        --key-file /root/cert/${domain}/privkey.pem \
        --fullchain-file /root/cert/${domain}/fullchain.pem --reloadcmd "${reloadCmd}" 2>&1)
    local installRc=$?
    echo "${installOutput}"

    local installWroteFiles=0
    if echo "${installOutput}" | grep -q "Installing key to:" && echo "${installOutput}" | grep -q "Installing full chain to:"; then
        installWroteFiles=1
    fi

    if [[ -f "/root/cert/${domain}/privkey.pem" && -f "/root/cert/${domain}/fullchain.pem" && (${installRc} -eq 0 || ${installWroteFiles} -eq 1) ]]; then
        msg "${green}Installing certificate succeeded, enabling auto renew...${plain}" \
            "${green}证书安装完成，正在启用自动续期…${plain}"
    else
        msg "${red}Installing certificate failed, exiting.${plain}" "${red}证书安装失败，已退出${plain}"
        if [[ ${cert_exists} -eq 0 ]]; then
            rm -rf ~/.acme.sh/${domain} ~/.acme.sh/${domain}_ecc
        fi
        systemctl start x-ui 2> /dev/null || rc-service x-ui start 2> /dev/null
        return 1
    fi

    # enable auto-renew
    ~/.acme.sh/acme.sh --upgrade --auto-upgrade
    if [ $? -ne 0 ]; then
        msg "${yellow}Auto renew setup had issues, certificate details:${plain}" \
            "${yellow}自动续期的设置有问题，证书信息：${plain}"
        ls -lah /root/cert/${domain}/
        # Secure permissions: private key readable only by owner
        chmod 600 $certPath/privkey.pem 2> /dev/null
        chmod 644 $certPath/fullchain.pem 2> /dev/null
    else
        msg "${green}Auto renew succeeded, certificate details:${plain}" "${green}自动续期已启用，证书信息：${plain}"
        ls -lah /root/cert/${domain}/
        # Secure permissions: private key readable only by owner
        chmod 600 $certPath/privkey.pem 2> /dev/null
        chmod 644 $certPath/fullchain.pem 2> /dev/null
    fi

    # start panel
    systemctl start x-ui 2> /dev/null || rc-service x-ui start 2> /dev/null

    # Prompt user to set panel paths after successful certificate installation
    if [[ "$NONINTERACTIVE" == "1" ]]; then
        setPanel="y"
    else
        read -rp "$(L "Would you like to set this certificate for the panel? (y/n): " \
            "是否将该证书用于面板？(y/n)：")" setPanel
    fi
    if [[ "$setPanel" == "y" || "$setPanel" == "Y" ]]; then
        local webCertFile="/root/cert/${domain}/fullchain.pem"
        local webKeyFile="/root/cert/${domain}/privkey.pem"

        if [[ -f "$webCertFile" && -f "$webKeyFile" ]]; then
            panel_cli cert -webCert "$webCertFile" -webCertKey "$webKeyFile"
            msg "${green}Certificate paths set for the panel${plain}" "${green}已设置面板的证书路径${plain}"
            msg "${green}Certificate File: $webCertFile${plain}" "${green}证书文件：$webCertFile${plain}"
            msg "${green}Private Key File: $webKeyFile${plain}" "${green}私钥文件：$webKeyFile${plain}"
            echo ""
            msg "${green}Access URL: https://${domain}:${existing_port}/${existing_webBasePath}${plain}" \
                "${green}访问地址：https://${domain}:${existing_port}/${existing_webBasePath}${plain}"
            msg "${yellow}Panel will restart to apply SSL certificate...${plain}" \
                "${yellow}面板将重启以启用证书…${plain}"
            systemctl restart x-ui 2> /dev/null || rc-service x-ui restart 2> /dev/null
        else
            msg "${red}Error: Certificate or private key file not found for domain: $domain.${plain}" \
                "${red}找不到 $domain 的证书文件或私钥文件${plain}"
        fi
    else
        msg "${yellow}Skipping panel path setting.${plain}" "${yellow}已跳过面板证书路径的设置${plain}"
    fi

    return 0
}

# Reusable interactive SSL setup (domain or IP)
# Sets global `SSL_HOST` to the chosen domain/IP for Access URL usage
prompt_and_setup_ssl() {
    local panel_port="$1"
    local web_base_path="$2"
    local server_ip="$3"

    local ssl_choice=""
    SSL_SCHEME="https"

    msg "${yellow}Choose SSL certificate setup method:${plain}" "${yellow}请选择 SSL 证书的设置方式：${plain}"
    msg "${green}1.${plain} Let's Encrypt for Domain (90-day validity, auto-renews)" \
        "${green}1.${plain} Let's Encrypt 域名证书（有效期 90 天，自动续期）"
    msg "${green}2.${plain} Let's Encrypt for IP Address (6-day validity, auto-renews)" \
        "${green}2.${plain} Let's Encrypt IP 证书（有效期 6 天，自动续期）"
    msg "${green}3.${plain} Custom SSL Certificate (Path to existing files)" \
        "${green}3.${plain} 自有证书（填写已有文件的路径）"
    msg "${green}4.${plain} Skip SSL (advanced — behind reverse proxy / SSH tunnel only)" \
        "${green}4.${plain} 跳过 SSL（高级选项，仅用于反向代理或 SSH 隧道）"
    msg "${blue}Note:${plain} Options 1 & 2 require port 80 open. Option 3 requires manual paths." \
        "${blue}注意：${plain}第 1、2 项需要开放 80 端口，第 3 项需要手动填写路径"
    msg "${blue}Note:${plain} Option 4 serves the panel over plain HTTP — only safe behind nginx/Caddy or an SSH tunnel." \
        "${blue}注意：${plain}第 4 项使用未加密的 HTTP，只有在 nginx/Caddy 之后或通过 SSH 隧道访问时才安全"
    if [[ "$NONINTERACTIVE" == "1" ]]; then
        case "${XUI_SSL_MODE:-none}" in
            domain) ssl_choice="1" ;;
            ip) ssl_choice="2" ;;
            none | "") ssl_choice="4" ;;
            *)
                msg "${yellow}Unknown XUI_SSL_MODE='${XUI_SSL_MODE}', defaulting to none (HTTP).${plain}" \
                    "${yellow}无法识别 XUI_SSL_MODE='${XUI_SSL_MODE}'，按 none（HTTP）处理${plain}"
                ssl_choice="4"
                ;;
        esac
    else
        read -rp "$(L "Choose an option (default 2 for IP): " "请输入选项（默认 2，IP 证书）：")" ssl_choice
        ssl_choice="${ssl_choice// /}" # Trim whitespace

        # Default to 2 (IP cert) if input is empty or invalid (not 1, 3 or 4)
        if [[ "$ssl_choice" != "1" && "$ssl_choice" != "3" && "$ssl_choice" != "4" ]]; then
            ssl_choice="2"
        fi
    fi

    case "$ssl_choice" in
        1)
            # User chose Let's Encrypt domain option
            msg "${green}Using Let's Encrypt for domain certificate...${plain}" \
                "${green}使用 Let's Encrypt 域名证书…${plain}"
            if ssl_cert_issue; then
                local cert_domain="${SSL_ISSUED_DOMAIN}"
                if [[ -z "${cert_domain}" ]]; then
                    cert_domain=$(~/.acme.sh/acme.sh --list 2> /dev/null | tail -1 | awk '{print $1}')
                fi

                if [[ -n "${cert_domain}" ]]; then
                    SSL_HOST="${cert_domain}"
                    msg "${green}✓ SSL certificate configured successfully with domain: ${cert_domain}${plain}" \
                        "${green}✓ 已为域名 ${cert_domain} 配置 SSL 证书${plain}"
                else
                    msg "${yellow}SSL setup may have completed, but domain extraction failed${plain}" \
                        "${yellow}SSL 可能已设置完成，但无法读取域名${plain}"
                    SSL_HOST="${server_ip}"
                fi
            else
                msg "${red}SSL certificate setup failed for domain mode.${plain}" "${red}域名证书设置失败${plain}"
                SSL_HOST="${server_ip}"
            fi
            ;;
        2)
            # User chose Let's Encrypt IP certificate option
            msg "${green}Using Let's Encrypt for IP certificate (shortlived profile)...${plain}" \
                "${green}使用 Let's Encrypt IP 证书（shortlived 配置）…${plain}"

            # Confirm the auto-detected IP before issuing for it: with asymmetric
            # routing / multi-WAN the echo services can return a transit address.
            if [[ "$NONINTERACTIVE" != "1" ]]; then
                local ip_confirm=""
                read -rp "$(L "Is ${server_ip} the correct incoming public IPv4 address for this server? [Default y]: " \
                    "${server_ip} 是这台服务器的公网 IPv4 地址吗？[默认 y]：")" ip_confirm
                if [[ -n "$ip_confirm" && "$ip_confirm" != "y" && "$ip_confirm" != "Y" ]]; then
                    server_ip=""
                    while [[ -z "$server_ip" ]]; do
                        read -rp "$(L "Please enter your server's public IPv4 address: " \
                            "请输入服务器的公网 IPv4 地址：")" server_ip
                        server_ip="${server_ip// /}"
                    if ! ip_ssl_ipv4 "$server_ip"; then
                            msg "${red}Invalid IPv4 address. Please try again.${plain}" \
                                "${red}IPv4 地址不正确，请重新输入${plain}"
                            server_ip=""
                        fi
                    done
                fi
            fi

            local ipv6_addr
            if ! ip_ssl_ipv4 "$server_ip"; then
                msg "${red}✗ IP certificate setup failed. Provide a valid public IPv4 address in the Normx menu.${plain}" \
                    "${red}✗ IP 证书设置失败，请在 Normx 菜单中填写正确的公网 IPv4 地址${plain}"
                SSL_HOST="${server_ip}"
            elif ! ipv6_addr=$(ip_ssl_select_ipv6 "$((1 - NONINTERACTIVE))" "${XUI_SSL_IPV6:-}"); then
                # A refused address neither shrinks the requested certificate nor aborts the install.
                msg "${red}✗ IP certificate setup failed. Correct XUI_SSL_IPV6, then issue it from the Normx menu.${plain}" \
                    "${red}✗ IP 证书设置失败，请更正 XUI_SSL_IPV6，再通过 Normx 菜单申请${plain}"
                SSL_HOST="${server_ip}"
            else
                # Stop panel if running (port 80 needed)
                if [[ $release == "alpine" ]]; then
                    rc-service x-ui stop > /dev/null 2>&1
                else
                    systemctl stop x-ui > /dev/null 2>&1
                fi

                if setup_ip_certificate "${server_ip}" "${ipv6_addr}"; then
                    SSL_HOST="${server_ip}"
                    msg "${green}✓ Let's Encrypt IP certificate configured successfully${plain}" \
                        "${green}✓ Let's Encrypt IP 证书配置完成${plain}"
                else
                    msg "${red}✗ IP certificate setup failed. Please check port 80 on both selected addresses.${plain}" \
                        "${red}✗ IP 证书设置失败，请检查所选地址的 80 端口${plain}"
                    SSL_HOST="${server_ip}"
                fi
            fi
            ;;
        3)
            # User chose Custom Paths (User Provided) option
            msg "${green}Using custom existing certificate...${plain}" "${green}使用自有证书…${plain}"
            local custom_cert=""
            local custom_key=""
            local custom_domain=""

            # 3.1 Request Domain to compose Panel URL later
            read -rp "$(L "Please enter domain name certificate issued for: " "请输入证书对应的域名：")" custom_domain
            custom_domain="${custom_domain// /}" # Remove spaces

            # 3.2 Loop for Certificate Path
            while true; do
                read -rp "$(L "Input certificate path (keywords: .crt / fullchain): " \
                    "请输入证书路径（.crt / fullchain）：")" custom_cert
                # Strip quotes if present
                custom_cert=$(echo "$custom_cert" | tr -d '"' | tr -d "'")

                if [[ -f "$custom_cert" && -r "$custom_cert" && -s "$custom_cert" ]]; then
                    break
                elif [[ ! -f "$custom_cert" ]]; then
                    msg "${red}Error: File does not exist! Try again.${plain}" "${red}文件不存在，请重新输入${plain}"
                elif [[ ! -r "$custom_cert" ]]; then
                    msg "${red}Error: File exists but is not readable (check permissions)!${plain}" \
                        "${red}文件存在但无法读取，请检查权限${plain}"
                else
                    msg "${red}Error: File is empty!${plain}" "${red}文件为空${plain}"
                fi
            done

            # 3.3 Loop for Private Key Path
            while true; do
                read -rp "$(L "Input private key path (keywords: .key / privatekey): " \
                    "请输入私钥路径（.key / privatekey）：")" custom_key
                # Strip quotes if present
                custom_key=$(echo "$custom_key" | tr -d '"' | tr -d "'")

                if [[ -f "$custom_key" && -r "$custom_key" && -s "$custom_key" ]]; then
                    break
                elif [[ ! -f "$custom_key" ]]; then
                    msg "${red}Error: File does not exist! Try again.${plain}" "${red}文件不存在，请重新输入${plain}"
                elif [[ ! -r "$custom_key" ]]; then
                    msg "${red}Error: File exists but is not readable (check permissions)!${plain}" \
                        "${red}文件存在但无法读取，请检查权限${plain}"
                else
                    msg "${red}Error: File is empty!${plain}" "${red}文件为空${plain}"
                fi
            done

            # 3.4 Apply Settings via x-ui binary
            ${xui_folder}/x-ui cert -webCert "$custom_cert" -webCertKey "$custom_key" > /dev/null 2>&1

            # Set SSL_HOST for composing Panel URL
            if [[ -n "$custom_domain" ]]; then
                SSL_HOST="$custom_domain"
            else
                SSL_HOST="${server_ip}"
            fi

            msg "${green}✓ Custom certificate paths applied.${plain}" "${green}✓ 已设置自有证书的路径${plain}"
            msg "${yellow}Note: You are responsible for renewing these files externally.${plain}" \
                "${yellow}注意：这些证书文件需要自行续期${plain}"

            # A failed restart is an ordinary (1) failure; 2 is reserved for the loopback bind below.
            systemctl restart x-ui > /dev/null 2>&1 || rc-service x-ui restart > /dev/null 2>&1 || return 1
            ;;
        4)
            echo ""
            msg "${red}⚠ Panel will be installed WITHOUT SSL/TLS.${plain}" "${red}⚠ 面板将不使用 SSL/TLS${plain}"
            msg "${yellow}Login credentials and cookies will travel as plain HTTP.${plain}" \
                "${yellow}登录凭据和 Cookie 将通过未加密的 HTTP 传输${plain}"
            msg "${yellow}Only safe when:${plain}" "${yellow}只有在以下情况才安全：${plain}"
            msg "${yellow}  • A reverse proxy (nginx, Caddy, Traefik) terminates TLS for you, or${plain}" \
                "${yellow}  • 由反向代理（nginx、Caddy、Traefik）处理 TLS${plain}"
            msg "${yellow}  • You access the panel exclusively via SSH tunnel${plain}" \
                "${yellow}  • 仅通过 SSH 隧道访问面板${plain}"
            echo ""

            SSL_SCHEME="http"
            SSL_HOST="${server_ip}"

            local bind_local=""
            if [[ "$NONINTERACTIVE" == "1" ]]; then
                # Cloud images must stay reachable on their public interface.
                bind_local="n"
            else
                read -rp "$(L "Bind the panel to 127.0.0.1 only? (recommended — forces SSH tunnel / reverse-proxy access) [y/N]: " \
                    "面板是否只监听 127.0.0.1？（推荐，之后只能通过 SSH 隧道或反向代理访问）[y/N]：")" bind_local
            fi
            if [[ "$bind_local" == "y" || "$bind_local" == "Y" ]]; then
                local listen_output listen_status=0
                listen_output=$(panel_raw setting -listenIP "127.0.0.1" 2>&1) || listen_status=$?
                if [[ "$listen_status" != 0 ]] || ! grep -Fxq "listen 127.0.0.1 set successfully" <<< "$listen_output"; then
                    panel_words <<< "$listen_output"
                    msg "${red}Failed to set the panel listen IP to 127.0.0.1, so installation stops here with the x-ui service stopped. Fix the error above, then rerun the installer.${plain}" \
                        "${red}无法将面板的监听 IP 设为 127.0.0.1，安装已停止，x-ui 服务处于停止状态。请解决上面的错误后重新运行安装脚本${plain}" >&2
                    # 2, not 1: a failed certificate (1) must not abort the install; this must.
                    return 2
                fi
                SSL_HOST="127.0.0.1"
                msg "${green}✓ Panel listen IP set to 127.0.0.1. Direct public access is closed once the service starts; a reverse proxy can still expose it.${plain}" \
                    "${green}✓ 面板的监听 IP 已设为 127.0.0.1。服务启动后无法从公网直接访问，仍可通过反向代理对外提供${plain}"
                echo ""
                msg "${green}SSH Port Forwarding — open the panel from your local machine via:${plain}" \
                    "${green}SSH 端口转发：在本地电脑上通过以下方式打开面板${plain}"
                msg "  Standard SSH command:" "  标准 SSH 命令："
                echo -e "  ${yellow}ssh -L 2222:127.0.0.1:${panel_port} root@${server_ip}${plain}"
                msg "  If using an SSH key:" "  使用 SSH 密钥时："
                echo -e "  ${yellow}ssh -i <sshkeypath> -L 2222:127.0.0.1:${panel_port} root@${server_ip}${plain}"
                msg "  Then open in your browser:" "  然后在浏览器中打开："
                echo -e "  ${yellow}http://localhost:2222/${web_base_path}${plain}"
                echo ""
                msg "${yellow}Alternative: point a reverse proxy (nginx/Caddy) at 127.0.0.1:${panel_port} and let it terminate TLS.${plain}" \
                    "${yellow}也可以将反向代理（nginx/Caddy）指向 127.0.0.1:${panel_port}，由它处理 TLS${plain}"
            else
                msg "${yellow}Panel will listen on all interfaces over plain HTTP. Make sure something else is terminating TLS in front of it.${plain}" \
                    "${yellow}面板将在所有地址上使用未加密的 HTTP，请确认前面有其他程序处理 TLS${plain}"
            fi

            systemctl restart x-ui > /dev/null 2>&1 || rc-service x-ui restart > /dev/null 2>&1
            msg "${green}✓ SSL setup skipped.${plain}" "${green}✓ 已跳过 SSL 设置${plain}"
            ;;
        *)
            msg "${red}Invalid option. Skipping SSL setup.${plain}" "${red}选项无效，已跳过 SSL 设置${plain}"
            SSL_HOST="${server_ip}"
            ;;
    esac
}

config_after_install() {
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
    local existing_hasDefaultCredential=$(printf '%s\n' "$settings" | awk '/^hasDefaultCredential: / {print $2}')
    local existing_port=$(printf '%s\n' "$settings" | awk '/^port: / {print $2}')
    # Properly detect empty cert by checking if cert: line exists and has content after it
    local existing_cert=$(panel_raw setting -getCert | grep 'cert:' | awk -F': ' '{print $2}' | tr -d '[:space:]')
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

    if [[ -z "$server_ip" ]]; then
        if [[ "$NONINTERACTIVE" == "1" ]]; then
            # Panel binds 0.0.0.0 regardless; the IP is only used to compose the
            # displayed access URL. Fall back to XUI_SERVER_IP or leave blank.
            server_ip="${XUI_SERVER_IP:-}"
        else
            msg "${yellow}Could not auto-detect server IP from any provider.${plain}" \
                "${yellow}无法自动获取服务器 IP${plain}"
            while [[ -z "$server_ip" ]]; do
                read -rp "$(L "Please enter your server's public IPv4 address: " \
                    "请输入服务器的公网 IPv4 地址：")" server_ip
                server_ip="${server_ip// /}"
                if [[ ! "$server_ip" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
                    msg "${red}Invalid IPv4 address. Please try again.${plain}" \
                        "${red}IPv4 地址不正确，请重新输入${plain}"
                    server_ip=""
                fi
            done
        fi
    fi

    if [[ -z "$existing_webBasePath" ]]; then
        if [[ "$existing_hasDefaultCredential" == "true" ]]; then
            local config_webBasePath="${XUI_WEB_BASE_PATH:-$(gen_random_string 18)}"
            local config_username="${XUI_USERNAME:-$(gen_random_string 10)}"
            local config_password="${XUI_PASSWORD:-$(gen_random_string 10)}"
            local config_port=""

            local db_label
            db_label=$(L "SQLite (/etc/x-ui/x-ui.db)" "SQLite（/etc/x-ui/x-ui.db）")
            echo ""
            echo -e "${green}═══════════════════════════════════════════${plain}"
            msg "${green}     Database Selection                    ${plain}" "${green}     选择数据库${plain}"
            echo -e "${green}═══════════════════════════════════════════${plain}"
            msg "  1) SQLite     (default — recommended for < 500 clients)" \
                "  1) SQLite（默认，推荐 500 个用户以内使用）"
            msg "  2) PostgreSQL (recommended for high client counts / many nodes)" \
                "  2) PostgreSQL（推荐用户或服务器较多时使用）"
            if [[ "$NONINTERACTIVE" == "1" ]]; then
                if [[ "${XUI_DB_TYPE:-sqlite}" == "postgres" ]]; then
                    db_choice="2"
                else
                    db_choice="1"
                fi
            else
                read -rp "$(L "Choose [1]: " "请选择 [1]：")" db_choice
                db_choice="${db_choice:-1}"
            fi
            if [[ "$db_choice" == "2" ]]; then
                local xui_env_file
                xui_env_file=$(xui_env_file_path)

                local xui_dsn=""
                local pg_mode=""
                local pg_local_installed=0
                while [[ -z "$xui_dsn" ]]; do
                    if [[ "$NONINTERACTIVE" == "1" ]]; then
                        if [[ -n "${XUI_DB_DSN:-}" ]]; then
                            xui_dsn="${XUI_DB_DSN}"
                            db_label=$(L "PostgreSQL (external)" "PostgreSQL（外部服务器）")
                            break
                        fi
                        msg "${yellow}Installing PostgreSQL locally (non-interactive)...${plain}" \
                            "${yellow}正在本机安装 PostgreSQL（非交互模式）…${plain}"
                        local pg_cred_file
                        pg_cred_file=$(mktemp 2> /dev/null) || pg_cred_file=$(mktemp -t x-ui-pg-creds.XXXXXXXX)
                        if [[ -n "${pg_cred_file}" ]] && xui_dsn=$(PG_CRED_FILE="${pg_cred_file}" install_postgres_local); then
                            pg_local_installed=1
                            if [[ -r "${pg_cred_file}" ]]; then
                                # shellcheck disable=SC1090
                                source "${pg_cred_file}"
                            fi
                            rm -f "${pg_cred_file}"
                            db_label=$(L "PostgreSQL (${PG_USER}@${PG_HOST}:${PG_PORT}/${PG_DB})" \
                                "PostgreSQL（${PG_USER}@${PG_HOST}:${PG_PORT}/${PG_DB}）")
                            break
                        fi
                        rm -f "${pg_cred_file}"
                        msg "${red}PostgreSQL installation failed in non-interactive mode; aborting.${plain}" \
                            "${red}PostgreSQL 在非交互模式下安装失败，已中止${plain}"
                        msg "${yellow}Set XUI_DB_DSN to use an existing server, or XUI_DB_TYPE=sqlite.${plain}" \
                            "${yellow}可设置 XUI_DB_DSN 使用已有的服务器，或设置 XUI_DB_TYPE=sqlite${plain}"
                        exit 1
                    fi
                    echo ""
                    msg "  1) Install PostgreSQL locally and create a dedicated user/db (recommended)" \
                        "  1) 在本机安装 PostgreSQL，并创建专用的用户和数据库（推荐）"
                    msg "  2) Use an existing PostgreSQL server (enter DSN)" \
                        "  2) 使用已有的 PostgreSQL 服务器（填写 DSN）"
                    read -rp "$(L "Choose [1]: " "请选择 [1]：")" pg_mode
                    pg_mode="${pg_mode:-1}"
                    if [[ "$pg_mode" == "2" ]]; then
                        while [[ -z "$xui_dsn" ]]; do
                            read -rp "$(L "Enter PostgreSQL DSN (postgres://user:pass@host:port/dbname?sslmode=disable): " \
                                "请输入 PostgreSQL DSN（postgres://user:pass@host:port/dbname?sslmode=disable）：")" xui_dsn
                            xui_dsn="${xui_dsn// /}"
                        done
                        db_label=$(L "PostgreSQL (external)" "PostgreSQL（外部服务器）")
                    else
                        msg "${yellow}Installing PostgreSQL — this may take a moment...${plain}" \
                            "${yellow}正在安装 PostgreSQL，可能需要一些时间…${plain}"
                        local pg_cred_file
                        pg_cred_file=$(mktemp 2> /dev/null) || pg_cred_file=$(mktemp -t x-ui-pg-creds.XXXXXXXX)
                        if [[ -z "${pg_cred_file}" ]]; then
                            msg "${red}Failed to create temporary credentials file.${plain}" \
                                "${red}无法创建临时凭据文件${plain}"
                            xui_dsn=""
                            continue
                        fi
                        if xui_dsn=$(PG_CRED_FILE="${pg_cred_file}" install_postgres_local); then
                            pg_local_installed=1
                            if [[ -r "${pg_cred_file}" ]]; then
                                # shellcheck disable=SC1090
                                source "${pg_cred_file}"
                            fi
                            rm -f "${pg_cred_file}"
                            db_label=$(L "PostgreSQL (${PG_USER}@${PG_HOST}:${PG_PORT}/${PG_DB})" \
                                "PostgreSQL（${PG_USER}@${PG_HOST}:${PG_PORT}/${PG_DB}）")
                        else
                            rm -f "${pg_cred_file}"
                            echo ""
                            msg "${red}PostgreSQL installation failed.${plain}" "${red}PostgreSQL 安装失败${plain}"
                            msg "  1) Retry local install" "  1) 重试本机安装"
                            msg "  2) Enter an external DSN instead" "  2) 改为填写外部 DSN"
                            msg "  3) Abort install" "  3) 中止安装"
                            msg "  4) Fall back to SQLite" "  4) 改用 SQLite"
                            read -rp "$(L "Choose [1]: " "请选择 [1]：")" pg_fail
                            pg_fail="${pg_fail:-1}"
                            case "$pg_fail" in
                                2) pg_mode="2" ;;
                                3)
                                    msg "${red}Install aborted.${plain}" "${red}安装已中止${plain}"
                                    exit 1
                                    ;;
                                4)
                                    db_choice="1"
                                    xui_dsn=""
                                    break
                                    ;;
                                *) xui_dsn="" ;;
                            esac
                        fi
                    fi
                done
                if [[ -n "$xui_dsn" ]]; then
                    install -d -m 755 "$(dirname "$xui_env_file")"
                    umask 077
                    cat > "$xui_env_file" << EOF
XUI_DB_TYPE=postgres
XUI_DB_DSN=${xui_dsn}
EOF
                    chmod 600 "$xui_env_file"
                    umask 022
                    export XUI_DB_TYPE=postgres
                    export XUI_DB_DSN="${xui_dsn}"
                    ensure_pg_client || msg "${yellow}⚠ Could not install pg_dump/pg_restore. In-panel database backup/restore will be unavailable until you install the postgresql-client package.${plain}" \
                        "${yellow}⚠ 无法安装 pg_dump/pg_restore。安装 postgresql-client 软件包之前，面板内的数据库备份和恢复不可用${plain}"
                fi
            fi

            config_port=$(select_panel_port) || exit 1

            local settings_output settings_status=0
            settings_output=$(panel_raw setting -username "${config_username}" -password "${config_password}" -port "${config_port}" -webBasePath "${config_webBasePath}" 2>&1) || settings_status=$?
            panel_words <<< "$settings_output"
            # Released CLIs may print a settings/database error and still exit 0.
            # Require all three existing success messages before claiming success.
            if [[ "$settings_status" != 0 ]] ||
                ! grep -Fxq "Port set successfully: ${config_port}" <<< "$settings_output" ||
                ! grep -Fxq 'Username and password updated successfully' <<< "$settings_output" ||
                ! grep -Fxq 'Base URI path set successfully' <<< "$settings_output"; then
                msg 'Failed to configure panel settings; installation aborted.' '面板设置失败，安装已中止' >&2
                exit 1
            fi

            echo ""
            echo -e "${green}═══════════════════════════════════════════${plain}"
            msg "${green}     SSL Certificate Setup (RECOMMENDED)   ${plain}" \
                "${green}     设置 SSL 证书（推荐）${plain}"
            echo -e "${green}═══════════════════════════════════════════${plain}"
            msg "${yellow}SSL is strongly recommended. Skip only if a reverse proxy${plain}" \
                "${yellow}强烈建议启用 SSL。只有在由反向代理或 SSH 隧道${plain}"
            msg "${yellow}or SSH tunnel handles TLS for you.${plain}" "${yellow}处理 TLS 时才可以跳过${plain}"
            msg "${yellow}Let's Encrypt now supports both domains and IP addresses!${plain}" \
                "${yellow}Let's Encrypt 现已支持域名和 IP 地址${plain}"
            echo ""

            prompt_and_setup_ssl "${config_port}" "${config_webBasePath}" "${server_ip}" || [[ $? != 2 ]] || return 2

            # Retrieve the API token for display
            local config_apiToken=$(panel_raw setting -getApiToken | grep -Eo 'apiToken: .+' | awk '{print $2}')

            # Display final credentials and access information
            echo ""
            echo -e "${green}═══════════════════════════════════════════${plain}"
            msg "${green}     Panel Installation Complete!         ${plain}" "${green}     面板安装完成${plain}"
            echo -e "${green}═══════════════════════════════════════════${plain}"
            msg "${green}Username:    ${config_username}${plain}" "${green}用户名：   ${config_username}${plain}"
            msg "${green}Password:    ${config_password}${plain}" "${green}密码：     ${config_password}${plain}"
            msg "${green}Port:        ${config_port}${plain}" "${green}端口：     ${config_port}${plain}"
            msg "${green}WebBasePath: ${config_webBasePath}${plain}" \
                "${green}面板路径： ${config_webBasePath}${plain}"
            msg "${green}Database:    ${db_label}${plain}" "${green}数据库：   ${db_label}${plain}"
            msg "${green}Access URL:  ${SSL_SCHEME}://${SSL_HOST}:${config_port}/${config_webBasePath}${plain}" \
                "${green}访问地址： ${SSL_SCHEME}://${SSL_HOST}:${config_port}/${config_webBasePath}${plain}"
            msg "${green}API Token:   ${config_apiToken}${plain}" "${green}API 令牌： ${config_apiToken}${plain}"
            echo -e "${green}═══════════════════════════════════════════${plain}"
            msg "${yellow}⚠ IMPORTANT: Save these credentials securely!${plain}" \
                "${yellow}⚠ 重要：请妥善保存以上信息${plain}"
            if [[ "$SSL_SCHEME" == "https" ]]; then
                msg "${yellow}⚠ SSL Certificate: Enabled and configured${plain}" \
                    "${yellow}⚠ SSL 证书：已启用并配置完成${plain}"
            else
                msg "${yellow}⚠ SSL Certificate: Skipped — panel is HTTP-only. Use a reverse proxy or SSH tunnel.${plain}" \
                    "${yellow}⚠ SSL 证书：已跳过，面板仅使用 HTTP，请通过反向代理或 SSH 隧道访问${plain}"
            fi

            if [[ "$db_choice" == "2" ]]; then
                echo ""
                msg "${green}PostgreSQL backup & restore is built into the panel:${plain}" \
                    "${green}面板内置 PostgreSQL 备份和恢复：${plain}"
                msg "  ${blue}${SSL_SCHEME}://${SSL_HOST}:${config_port}/${config_webBasePath}${plain} → Settings → Backup and updates" \
                    "  ${blue}${SSL_SCHEME}://${SSL_HOST}:${config_port}/${config_webBasePath}${plain} → 设置 → 备份与更新"
                msg "${yellow}  Back Up downloads a pg_dump .dump file; Restore reloads it via pg_restore.${plain}" \
                    "${yellow}  备份会下载 pg_dump 生成的 .dump 文件，恢复时通过 pg_restore 导入${plain}"
            fi

            if [[ "$db_choice" == "2" && "$pg_local_installed" == "1" ]]; then
                echo ""
                echo -e "${green}═══════════════════════════════════════════${plain}"
                msg "${green}     PostgreSQL Credentials               ${plain}" \
                    "${green}     PostgreSQL 凭据${plain}"
                echo -e "${green}═══════════════════════════════════════════${plain}"
                msg "${green}DB Name:    ${PG_DB}${plain}" "${green}数据库名： ${PG_DB}${plain}"
                msg "${green}Username:   ${PG_USER}${plain}" "${green}用户名：   ${PG_USER}${plain}"
                msg "${green}Password:   ${PG_PASS}${plain}" "${green}密码：     ${PG_PASS}${plain}"
                msg "${green}Host:       ${PG_HOST}${plain}" "${green}主机：     ${PG_HOST}${plain}"
                msg "${green}Port:       ${PG_PORT}${plain}" "${green}端口：     ${PG_PORT}${plain}"
                msg "${green}DSN:        ${xui_dsn}${plain}" "${green}DSN：      ${xui_dsn}${plain}"
                msg "${green}Env file:   ${xui_env_file}${plain}" "${green}环境文件： ${xui_env_file}${plain}"
                echo -e "${green}-------------------------------------------${plain}"
                msg "${green}Connect from this server:${plain}" "${green}在这台服务器上连接：${plain}"
                msg "  ${blue}sudo -u postgres psql -d ${PG_DB}${plain}      (as the postgres superuser)" \
                    "  ${blue}sudo -u postgres psql -d ${PG_DB}${plain}      （使用 postgres 超级用户）"
                echo -e "  ${blue}PGPASSWORD='${PG_PASS}' psql -h ${PG_HOST} -p ${PG_PORT} -U ${PG_USER} -d ${PG_DB}${plain}"
                echo -e "${green}═══════════════════════════════════════════${plain}"
                msg "${yellow}⚠ The panel reads these credentials from ${xui_env_file}.${plain}" \
                    "${yellow}⚠ 面板从 ${xui_env_file} 读取以上凭据${plain}"
                msg "${yellow}⚠ Save the password — it is not stored anywhere else in plain text.${plain}" \
                    "${yellow}⚠ 请保存密码，其他地方没有明文记录${plain}"
                unset PG_USER PG_PASS PG_HOST PG_PORT PG_DB
            fi

            # Persist a machine-parseable credentials file for cloud-init / MOTD.
            : "${SSL_SCHEME:=https}"
            : "${SSL_HOST:=${server_ip}}"
            local db_type_out="sqlite"
            [[ "$db_choice" == "2" ]] && db_type_out="postgres"
            write_install_result "${config_username}" "${config_password}" "${config_port}" \
                "${config_webBasePath}" "${SSL_SCHEME}" "${SSL_HOST}" "${config_apiToken}" "${db_type_out}"
        else
            local config_webBasePath=$(gen_random_string 18)
            msg "${yellow}WebBasePath is missing or set to root. Generating a new one...${plain}" \
                "${yellow}面板路径缺失或为根路径，正在生成新的路径…${plain}"
            panel_cli setting -webBasePath "${config_webBasePath}"
            msg "${green}New WebBasePath: ${config_webBasePath}${plain}" \
                "${green}新的面板路径：${config_webBasePath}${plain}"

            # If the panel is already installed but no certificate is configured, prompt for SSL now
            if [[ -z "${existing_cert}" ]]; then
                echo ""
                echo -e "${green}═══════════════════════════════════════════${plain}"
                msg "${green}     SSL Certificate Setup (RECOMMENDED)   ${plain}" \
                    "${green}     设置 SSL 证书（推荐）${plain}"
                echo -e "${green}═══════════════════════════════════════════${plain}"
                msg "${yellow}Let's Encrypt now supports both domains and IP addresses!${plain}" \
                    "${yellow}Let's Encrypt 现已支持域名和 IP 地址${plain}"
                echo ""
                prompt_and_setup_ssl "${existing_port}" "${config_webBasePath}" "${server_ip}" || [[ $? != 2 ]] || return 2
                msg "${green}Access URL:  ${SSL_SCHEME}://${SSL_HOST}:${existing_port}/${config_webBasePath}${plain}" \
                    "${green}访问地址：${SSL_SCHEME}://${SSL_HOST}:${existing_port}/${config_webBasePath}${plain}"
            else
                # If a cert already exists, just show the access URL
                msg "${green}Access URL: https://${server_ip}:${existing_port}/${config_webBasePath}${plain}" \
                    "${green}访问地址：https://${server_ip}:${existing_port}/${config_webBasePath}${plain}"
            fi
        fi
    else
        if [[ "$existing_hasDefaultCredential" == "true" ]]; then
            local config_username="${XUI_USERNAME:-$(gen_random_string 10)}"
            local config_password="${XUI_PASSWORD:-$(gen_random_string 10)}"

            msg "${yellow}Default credentials detected. Security update required...${plain}" \
                "${yellow}检测到默认登录凭据，出于安全需要更换…${plain}"
            panel_cli setting -username "${config_username}" -password "${config_password}"
            msg "Generated new random login credentials:" "已生成新的随机登录凭据："
            echo -e "###############################################"
            msg "${green}Username: ${config_username}${plain}" "${green}用户名：${config_username}${plain}"
            msg "${green}Password: ${config_password}${plain}" "${green}密码：${config_password}${plain}"
            echo -e "###############################################"

            # Persist a machine-parseable credentials file for cloud-init / MOTD.
            local config_apiToken
            config_apiToken=$(panel_raw setting -getApiToken | grep -Eo 'apiToken: .+' | awk '{print $2}')
            : "${SSL_SCHEME:=https}"
            : "${SSL_HOST:=${server_ip}}"
            write_install_result "${config_username}" "${config_password}" "${existing_port}" \
                "${existing_webBasePath}" "${SSL_SCHEME}" "${SSL_HOST}" "${config_apiToken}" "${XUI_DB_TYPE:-sqlite}"
        else
            msg "${green}Username, Password, and WebBasePath are properly set.${plain}" \
                "${green}用户名、密码和面板路径均已设置${plain}"
        fi

        # Existing install: if no cert configured, prompt user for SSL setup
        # Properly detect empty cert by checking if cert: line exists and has content after it
        existing_cert=$(panel_raw setting -getCert | grep 'cert:' | awk -F': ' '{print $2}' | tr -d '[:space:]')
        if [[ -z "$existing_cert" ]]; then
            echo ""
            echo -e "${green}═══════════════════════════════════════════${plain}"
            msg "${green}     SSL Certificate Setup (RECOMMENDED)   ${plain}" \
                "${green}     设置 SSL 证书（推荐）${plain}"
            echo -e "${green}═══════════════════════════════════════════${plain}"
            msg "${yellow}Let's Encrypt now supports both domains and IP addresses!${plain}" \
                "${yellow}Let's Encrypt 现已支持域名和 IP 地址${plain}"
            echo ""
            prompt_and_setup_ssl "${existing_port}" "${existing_webBasePath}" "${server_ip}" || [[ $? != 2 ]] || return 2
            msg "${green}Access URL:  ${SSL_SCHEME}://${SSL_HOST}:${existing_port}/${existing_webBasePath}${plain}" \
                "${green}访问地址：${SSL_SCHEME}://${SSL_HOST}:${existing_port}/${existing_webBasePath}${plain}"
        else
            msg "${green}SSL certificate already configured. No action needed.${plain}" \
                "${green}SSL 证书已配置，无需操作${plain}"
        fi
    fi
    return 0 # only the explicit loopback failure above may return 2
}

xui_env_file_path() {
    case "$release" in
        ubuntu | debian | armbian) printf '/etc/default/x-ui\n' ;;
        arch | manjaro | parch | alpine) printf '/etc/conf.d/x-ui\n' ;;
        *) printf '/etc/sysconfig/x-ui\n' ;;
    esac
}

load_xui_env() {
    local envfile="${1:-}"
    [[ -n "$envfile" ]] || envfile=$(xui_env_file_path)
    if [[ -r "$envfile" ]]; then
        set -a
        # shellcheck disable=SC1090
        source "$envfile"
        set +a
    fi
}

# Delegate only to releases that can honor and persist the administrator's choice.
setup_fail2ban() {
    if [[ ! -x /usr/bin/x-ui ]] || ! grep -Fq 'setup_fail2ban_for_lifecycle()' /usr/bin/x-ui; then
        msg "${yellow}This release does not support the persistent IP Limit setup policy. Skipping automatic setup.${plain}" \
            "${yellow}该版本不支持保存 IP 限制的设置，已跳过自动设置${plain}"
        return 0
    fi
    if ! /usr/bin/x-ui setup-fail2ban "${1:-install}"; then
        msg "${yellow}Fail2ban setup did not finish. Use the IP Limit menu to check its configuration.${plain}" \
            "${yellow}Fail2ban 设置未完成，请在 IP 限制管理菜单中检查配置${plain}"
    fi
    return 0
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

    load_xui_env "$env_file"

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
        curl -fLRo "$temp_file" "$source" > /dev/null 2>&1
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

# resolve_latest_tag prints the latest stable release tag. It prefers the web
# releases/latest redirect, which is not subject to the unauthenticated API's
# 60 req/h-per-IP limit that trips shared CI/CGNAT addresses (the install then
# fails with "Failed to fetch x-ui version"), and falls back to the API.
resolve_latest_tag() {
    local url tag
    url=$(curl -sSLI -o /dev/null -w '%{url_effective}' --retry 5 --retry-delay 3 --connect-timeout 15 --max-time 60 "https://github.com/Lruri-sc/normx/releases/latest" 2>/dev/null)
    tag=${url##*/tag/}
    if [[ "$tag" != "$url" && -n "$tag" && "$tag" != "latest" ]]; then
        echo "$tag"
        return 0
    fi
    curl -Ls --retry 5 --retry-delay 3 --connect-timeout 15 --max-time 60 "https://api.github.com/repos/Lruri-sc/normx/releases/latest" | sed -nE 's/.*"tag_name"[[:space:]]*:[[:space:]]*"([^"]+)".*/\1/p'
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
    code=$(curl -sL --retry 3 --retry-delay 3 --connect-timeout 15 --max-time 60 -o "${sums}" -w '%{http_code}' "${url}.sha256") || curl_rc=$?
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

# Older tags predate some of these files (x-ui.rc arrived in v2.8.4). Serving
# main's copy against an old binary is the mismatch this pinning exists to
# prevent, so probe before anything is stopped or removed and refuse the tag.
require_repo_files() {
    local ref="$1" name status
    shift
    [[ "${ref}" == "main" ]] && return 0
    for name in "$@"; do
        status=$(curl -sIL --retry 3 --connect-timeout 15 -o /dev/null -w '%{http_code}' "https://raw.githubusercontent.com/Lruri-sc/normx/${ref}/${name}")
        if [[ "${status}" != "200" ]]; then
            msg "${red}${name} is not available for ${ref} (HTTP ${status})${plain}" \
                "${red}${ref} 中没有 ${name}（HTTP ${status}）${plain}"
            msg "${red}Install a release that ships it, or 'dev' for the rolling build. Your existing installation has not been touched.${plain}" \
                "${red}请安装包含该文件的版本，或使用 dev 安装滚动构建。原有安装未受影响${plain}"
            exit 1
        fi
    done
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

# Staging and temporary downloads are disposable. A backup may be the only
# remaining copy of custom files, so retain it on every failed installation.
_cleanup_install_exit() {
    local code=$?
    [[ -z "${install_stage:-}" ]] || rm -rf -- "${install_stage}"
    [[ -z "${xui_script_temp:-}" ]] || rm -f -- "${xui_script_temp}"
    [[ -z "${xui_rc_temp:-}" ]] || rm -f -- "${xui_rc_temp}"
    if [[ "$code" -ne 0 ]]; then
        if [[ -n "${custom_bin_backup:-}" && -d "${custom_bin_backup}" ]]; then
            msg "${yellow}Custom bin backup retained at ${custom_bin_backup}${plain}" \
                "${yellow}自定义 bin 的备份保留在 ${custom_bin_backup}${plain}" >&2
        fi
        if [[ "${restore_old_service:-}" == "true" ]] &&
            { [[ "${backup_moving:-}" != "true" ]] ||
                [[ -d "${xui_folder}/bin" && ! -e "${custom_bin_backup}/bin" && ! -L "${custom_bin_backup}/bin" ]]; }; then
            if [[ "$release" == "alpine" ]]; then
                rc-service x-ui start || msg "Failed to restart the previous x-ui service" \
                    "无法重新启动原来的 x-ui 服务" >&2
            else
                systemctl start x-ui || msg "Failed to restart the previous x-ui service" \
                    "无法重新启动原来的 x-ui 服务" >&2
            fi
        fi
    fi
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

install_x-ui() {
    load_xui_env
    xui_folder="$(normalize_xui_folder "${XUI_MAIN_FOLDER-$xui_folder}")" || {
        msg "${red}Invalid XUI_MAIN_FOLDER${plain}" "${red}XUI_MAIN_FOLDER 无效${plain}"
        exit 1
    }
    local install_parent
    install_parent="$(dirname "${xui_folder}")"
    cd "${install_parent}" || {
        msg "${red}Failed to enter install parent directory: ${install_parent}${plain}" \
            "${red}无法进入安装目录的上级目录：${install_parent}${plain}"
        exit 1
    }
    local fail2ban_mode=install
    if [[ -x "${xui_folder}/x-ui" ]]; then
        fail2ban_mode=update
    fi
    local archive
    install_stage=""
    custom_bin_backup=""
    xui_script_temp=""
    xui_rc_temp=""
    restore_old_service=false
    backup_moving=false
    trap _cleanup_install_exit EXIT
    trap 'exit 143' TERM
    trap 'exit 130' INT
    install_stage="$(mktemp -d "${install_parent}/.x-ui-install-stage.XXXXXX")" || {
        msg "${red}Failed to create install staging directory${plain}" "${red}无法创建临时安装目录${plain}"
        exit 1
    }
    archive="${install_stage}/x-ui-linux-$(arch).tar.gz"

    # Download resources
    if [ $# == 0 ]; then
        tag_version=$(resolve_latest_tag)
        if [[ -z "$tag_version" ]]; then
            msg "${red}Failed to fetch the Normx version, it may be due to GitHub API restrictions, please try it later${plain}" \
                "${red}无法获取 Normx 的版本，可能是 GitHub API 限制，请稍后重试${plain}"
            exit 1
        fi
        if [[ ! "$tag_version" =~ ^v?[0-9]{1,6}\.[0-9]{1,6}(\.[0-9]{1,6})?([.-][0-9A-Za-z.-]+)?$ ]]; then
            msg "${red}GitHub API returned an unexpected Normx version: ${tag_version}${plain}" \
                "${red}GitHub API 返回的版本不正确：${tag_version}${plain}"
            exit 1
        fi
        msg "Got Normx latest version: ${tag_version}, beginning the installation..." \
            "Normx 最新版本：${tag_version}，开始安装…"
        curl -fLR --retry 5 --retry-delay 3 --connect-timeout 15 --speed-limit 1 --speed-time 300 -o "${archive}" "https://github.com/Lruri-sc/normx/releases/download/${tag_version}/x-ui-linux-$(arch).tar.gz"
        if [[ $? -ne 0 ]]; then
            msg "${red}Downloading Normx failed, please be sure that your server can access GitHub ${plain}" \
                "${red}Normx 下载失败，请确认服务器能访问 GitHub${plain}"
            exit 1
        fi
        if [[ ! -s "${archive}" ]]; then
            rm -f "${archive}"
            msg "${red}Downloaded Normx release archive is empty${plain}" "${red}下载的 Normx 安装包为空${plain}"
            exit 1
        fi
        verify_release_checksum "https://github.com/Lruri-sc/normx/releases/download/${tag_version}/x-ui-linux-$(arch).tar.gz" "${archive}" "latest" || exit 1
    else
        tag_version=$1
        # The rolling dev channel ships under a fixed, non-semver tag that is
        # force-moved to the latest main commit on every push. Accept `dev` as a
        # convenient alias and skip the numeric floor check for it.
        if [[ "$tag_version" == "dev" || "$tag_version" == "dev-latest" ]]; then
            tag_version="dev-latest"
            msg "${yellow}Installing the rolling dev build (tag: dev-latest). This is a per-commit pre-release, not a stable version.${plain}" \
                "${yellow}正在安装滚动开发版（标签 dev-latest），该版本随每次提交发布，不是稳定版${plain}"
        else
            tag_version_numeric=${tag_version#v}
            min_version="2.3.5"

            if [[ "$(printf '%s\n' "$min_version" "$tag_version_numeric" | sort -V | head -n1)" != "$min_version" ]]; then
                msg "${red}Please use a newer version (at least v2.3.5). Exiting installation.${plain}" \
                    "${red}请使用更新的版本（v2.3.5 或更高），安装已退出${plain}"
                exit 1
            fi
        fi

        url="https://github.com/Lruri-sc/normx/releases/download/${tag_version}/x-ui-linux-$(arch).tar.gz"
        msg "Beginning to install Normx ${tag_version}" "开始安装 Normx ${tag_version}"
        curl -fLR --retry 5 --retry-delay 3 --connect-timeout 15 --speed-limit 1 --speed-time 300 -o "${archive}" "${url}"
        if [[ $? -ne 0 ]]; then
            msg "${red}Download Normx ${tag_version} failed, please check if the version exists ${plain}" \
                "${red}Normx ${tag_version} 下载失败，请确认该版本存在${plain}"
            exit 1
        fi
        if [[ ! -s "${archive}" ]]; then
            rm -f "${archive}"
            msg "${red}Downloaded Normx release archive is empty${plain}" "${red}下载的 Normx 安装包为空${plain}"
            exit 1
        fi
        verify_release_checksum "${url}" "${archive}" "${tag_version}" || exit 1
    fi
    # x-ui.sh, x-ui.rc and the unit files must come from the same release as
    # the binary; only the rolling dev build tracks main.
    local script_ref="${tag_version}"
    if [[ "${tag_version}" == "dev-latest" ]]; then
        script_ref="main"
    fi
    # The unit files are only fetched when the release tarball lacks them, so
    # they are checked at that point instead of here.
    local required_files=("x-ui.sh")
    [[ $release == "alpine" ]] && required_files+=("x-ui.rc")
    require_repo_files "${script_ref}" "${required_files[@]}"
    xui_script_temp="/usr/bin/x-ui-temp.$$"
    rm -f "${xui_script_temp}"
    curl -fLRo "${xui_script_temp}" "https://raw.githubusercontent.com/Lruri-sc/normx/${script_ref}/x-ui.sh"
    if [[ $? -ne 0 ]]; then
        rm -f "${xui_script_temp}" "${archive}"
        msg "${red}Failed to download x-ui.sh${plain}" "${red}x-ui.sh 下载失败${plain}"
        exit 1
    fi
    if ! is_nonempty_regular_file "${xui_script_temp}"; then
        rm -f "${xui_script_temp}" "${archive}"
        msg "${red}Downloaded x-ui.sh is empty${plain}" "${red}下载的 x-ui.sh 为空${plain}"
        exit 1
    fi

    # Extract and verify the release archive in a staging directory BEFORE
    # stopping or removing any existing installation, so a corrupt tarball
    # leaves the previous installation and its bin/ untouched.
    if ! tar -xzf "${archive}" -C "${install_stage}"; then
        rm -rf "${install_stage}" "${archive}" "${xui_script_temp}"
        msg "${red}Failed to extract the Normx release archive -- the previous installation was left untouched${plain}" \
            "${red}Normx 安装包解压失败，原有安装未受影响${plain}"
        exit 1
    fi
    rm -f "${archive}"
    if [[ -L "${install_stage}/x-ui" || ! -d "${install_stage}/x-ui" ]] ||
        ! is_nonempty_regular_file "${install_stage}/x-ui/x-ui"; then
        msg "${red}Extracted release must contain a real x-ui directory and a nonempty regular x-ui binary -- the previous installation was left untouched${plain}" \
            "${red}安装包中没有有效的 x-ui 目录或 x-ui 程序，原有安装未受影响${plain}"
        exit 1
    fi

    # Stop x-ui service and remove old resources
    if [[ -e "${xui_folder}/" ]]; then
        if [[ $release == "alpine" ]]; then
            if rc-service x-ui status > /dev/null 2>&1; then
                restore_old_service=true
                rc-service x-ui stop || exit 1
            else
                rc-service x-ui stop
            fi
        else
            if systemctl is-active --quiet x-ui; then
                restore_old_service=true
                systemctl stop x-ui || exit 1
            else
                systemctl stop x-ui
            fi
        fi
        # Kill any leftover mtg (MTProto) sidecars. x-ui runs them outside its own
        # lifecycle, so on Linux a stale one can survive the stop and keep holding
        # an inbound port with an outdated secret, silently breaking new clients.
        # The freshly installed panel respawns a clean mtg per inbound on start.
        pkill -f 'mtg-linux-[^ ]* run ' > /dev/null 2>&1 || true
        pkill -f 'tuic-server.*-c .*bin/tuic/tuic_[0-9]+\.json' > /dev/null 2>&1 || true

        # bin/ is about to be replaced by the fresh staged tree below. Preserve
        # any admin-placed files (e.g. custom geoip/geosite files) via an atomic
        # rename on the same filesystem.
        if [[ -d "${xui_folder}/bin" ]]; then
            custom_bin_backup="$(mktemp -d "${install_parent}/x-ui-bin-backup.XXXXXX")" || exit 1
            if [[ -L "${xui_folder}/bin" ]]; then
                # Copy the linked directory contents before removing the old tree.
                if ! cp -a "${xui_folder}/bin/." "${custom_bin_backup}/bin"; then
                    msg "${red}Could not back up linked bin/; installation aborted${plain}" \
                        "${red}无法备份链接形式的 bin/，安装已中止${plain}"
                    exit 1
                fi
            else
                backup_moving=true
                if ! mv "${xui_folder}/bin" "${custom_bin_backup}/bin"; then
                    # A failed rename normally leaves the live tree intact.
                    if [[ -d "${xui_folder}/bin" && ! -e "${custom_bin_backup}/bin" && ! -L "${custom_bin_backup}/bin" ]]; then
                        rmdir "${custom_bin_backup}"
                        custom_bin_backup=""
                        backup_moving=false
                    else
                        restore_old_service=false
                    fi
                    msg "${red}Could not back up bin/; installation aborted${plain}" \
                        "${red}无法备份 bin/，安装已中止${plain}"
                    exit 1
                fi
            fi
        fi
        restore_old_service=false
        if ! rm -rf -- "${xui_folder}"; then
            msg "${red}Could not remove the previous x-ui tree${plain}" "${red}无法删除原来的 x-ui 目录${plain}"
            exit 1
        fi
    fi
    if [[ -e "${xui_folder}" || -L "${xui_folder}" ]]; then
        msg "${red}Installation destination still exists: ${xui_folder}${plain}" \
            "${red}安装目录仍然存在：${xui_folder}${plain}"
        exit 1
    fi

    if ! mv "${install_stage}/x-ui" "${xui_folder}"; then
        rm -rf "${install_stage}" "${xui_script_temp}"
        msg "${red}Failed to move staged x-ui tree into ${xui_folder}${plain}" \
            "${red}无法将新文件移动到 ${xui_folder}${plain}"
        exit 1
    fi
    rm -rf "${install_stage}"
    install_stage=""

    cd "${xui_folder}" || {
        rm -f "${xui_script_temp}"
        msg "${red}Failed to enter ${xui_folder}${plain}" "${red}无法进入 ${xui_folder}${plain}"
        exit 1
    }
    if ! is_nonempty_regular_file x-ui; then
        msg "${red}Installed x-ui binary is invalid${plain}" "${red}安装后的 x-ui 程序无效${plain}"
        exit 1
    fi
    chmod +x x-ui
    if [[ -f x-ui.sh ]]; then
        chmod +x x-ui.sh
    fi

    # Check the system's architecture and rename the file accordingly.
    # The panel binary maps GOARCH=arm to "arm32" (internal/xray/process.go),
    # so the Xray binary must be named xray-linux-arm32; mtg keeps plain "arm".
    if [[ $(arch) == "armv5" || $(arch) == "armv6" || $(arch) == "armv7" ]]; then
        mv bin/xray-linux-$(arch) bin/xray-linux-arm32
        chmod +x bin/xray-linux-arm32
        if [[ -f bin/mtg-linux-$(arch) ]]; then
            mv bin/mtg-linux-$(arch) bin/mtg-linux-arm
            chmod +x bin/mtg-linux-arm
        fi
    fi
    chmod +x x-ui bin/xray-linux-$(arch)
    if [[ -f bin/mtg-linux-arm ]]; then
        chmod +x bin/mtg-linux-arm
    elif [[ -f bin/mtg-linux-$(arch) ]]; then
        chmod +x bin/mtg-linux-$(arch)
    fi

    # Restore anything from the old bin/ that the fresh release doesn't ship
    # (custom geoip/geosite files, or anything else an admin hand-placed
    # there) -- never overwrites a same-named file the new release provides,
    # so bundled assets (geoip.dat, geosite.dat, ...) still get the fresh
    # per-release copy. Runs after the arch-rename above so xray-linux-arm32/
    # mtg-linux-arm already exist under their final names there and aren't
    # mistaken for custom files needing a restore. Skips paths the panel
    # itself regenerates at runtime (config.json, mtproto/*.toml -- see
    # internal/xray/process.go, internal/mtproto/manager.go): those aren't
    # admin-placed, and restoring a stale one only resurrects dead state (an
    # orphaned mtg config for a since-deleted inbound) or the wrong
    # directory permissions.
    if [[ -n "${custom_bin_backup}" ]]; then
        local restored_custom_bin=()
        local restore_list="${custom_bin_backup}/.restore-files"
        if ! find "${custom_bin_backup}/bin" \( -type f -o -type l \) -print0 > "${restore_list}"; then
            msg "${red}Could not enumerate custom bin files${plain}" "${red}无法列出 bin 中的自定义文件${plain}"
            exit 1
        fi
        while IFS= read -r -d '' f; do
            local rel="${f#"${custom_bin_backup}/bin"/}"
            case "${rel}" in
                config.json | mtproto | mtproto/* | tuic | tuic/* | tuic-server | tuic-server-*) continue ;;
            esac
            if [[ ! -e "bin/${rel}" && ! -L "bin/${rel}" ]]; then
                if ! mkdir -p "bin/$(dirname "${rel}")" || ! cp -a "${f}" "bin/${rel}"; then
                    msg "${red}Could not restore custom bin file: ${rel}${plain}" \
                        "${red}无法恢复 bin 中的自定义文件：${rel}${plain}"
                    exit 1
                fi
                restored_custom_bin+=("${rel}")
            fi
        done < "${restore_list}"
        if rm -rf -- "${custom_bin_backup}"; then
            custom_bin_backup=""
        else
            msg "${yellow}Custom files restored; backup remains at ${custom_bin_backup}${plain}" \
                "${yellow}自定义文件已恢复，备份保留在 ${custom_bin_backup}${plain}"
        fi
        if [[ ${#restored_custom_bin[@]} -gt 0 ]]; then
            msg "${green}Restored custom file(s) in bin/ not shipped by this release: ${restored_custom_bin[*]}${plain}" \
                "${green}已恢复 bin/ 中该版本不包含的自定义文件：${restored_custom_bin[*]}${plain}"
        fi
    fi
    rm -f bin/tuic-server bin/tuic-server-* > /dev/null 2>&1 || true
    rm -rf bin/tuic > /dev/null 2>&1 || true

    # Update x-ui cli and se set permission
    mv -f "${xui_script_temp}" /usr/bin/x-ui
    if [[ $? -ne 0 ]]; then
        rm -f "${xui_script_temp}"
        msg "${red}Failed to install x-ui.sh${plain}" "${red}x-ui.sh 安装失败${plain}"
        exit 1
    fi
    xui_script_temp=""
    chmod +x /usr/bin/x-ui
    link_normx_command
    mkdir -p /var/log/x-ui
    config_after_install || [[ $? != 2 ]] || {
        msg "${red}ERROR: The panel could not be restricted to 127.0.0.1; stopping installation.${plain}" \
            "${red}错误：无法将面板限制为只监听 127.0.0.1，安装已停止${plain}" >&2
        exit 1
    }
    # Certificate setup may have started the panel, and a running panel keeps its database locked.
    if [[ $release == "alpine" ]]; then
        rc-service x-ui stop > /dev/null 2>&1
    else
        systemctl stop x-ui > /dev/null 2>&1
    fi
    if ! panel_cli migrate; then
        msg "${red}ERROR: Database migration failed; stopping installation.${plain}" \
            "${red}错误：数据库迁移失败，安装已停止${plain}" >&2
        exit 1
    fi
    setup_fail2ban "$fail2ban_mode"

    # Etckeeper compatibility
    if [ -d "/etc/.git" ]; then
        if [ -f "/etc/.gitignore" ]; then
            if ! grep -q "x-ui/x-ui.db" "/etc/.gitignore"; then
                echo "" >> "/etc/.gitignore"
                echo "x-ui/x-ui.db" >> "/etc/.gitignore"
                msg "${green}Added x-ui.db to /etc/.gitignore for etckeeper${plain}" \
                    "${green}已将 x-ui.db 加入 /etc/.gitignore（用于 etckeeper）${plain}"
            fi
        else
            echo "x-ui/x-ui.db" > "/etc/.gitignore"
            msg "${green}Created /etc/.gitignore and added x-ui.db for etckeeper${plain}" \
                "${green}已创建 /etc/.gitignore 并加入 x-ui.db（用于 etckeeper）${plain}"
        fi
    fi

    if [[ $release == "alpine" ]]; then
        xui_rc_temp="/etc/init.d/x-ui.tmp.$$"
        rm -f "${xui_rc_temp}"
        curl -fLRo "${xui_rc_temp}" "https://raw.githubusercontent.com/Lruri-sc/normx/${script_ref}/x-ui.rc"
        if [[ $? -ne 0 ]]; then
            rm -f "${xui_rc_temp}"
            msg "${red}Failed to download x-ui.rc${plain}" "${red}x-ui.rc 下载失败${plain}"
            exit 1
        fi
        if [[ ! -s "${xui_rc_temp}" ]]; then
            rm -f "${xui_rc_temp}"
            msg "${red}Downloaded x-ui.rc is empty${plain}" "${red}下载的 x-ui.rc 为空${plain}"
            exit 1
        fi
        mv -f "${xui_rc_temp}" /etc/init.d/x-ui
        if [[ $? -ne 0 ]]; then
            rm -f "${xui_rc_temp}"
            msg "${red}Failed to install x-ui.rc${plain}" "${red}x-ui.rc 安装失败${plain}"
            exit 1
        fi
        xui_rc_temp=""
        chmod +x /etc/init.d/x-ui
        rc-update add x-ui
        rc-service x-ui restart
    else
        # Install systemd service file
        service_installed=false

        if [ -f "x-ui.service" ]; then
            msg "${green}Found x-ui.service in extracted files, installing...${plain}" \
                "${green}安装包中有 x-ui.service，正在安装…${plain}"
            if _install_xui_service_unit "x-ui.service" "false"; then
                service_installed=true
            fi
        fi

        if [ "$service_installed" = false ]; then
            case "${release}" in
                ubuntu | debian | armbian)
                    if [ -f "x-ui.service.debian" ]; then
                        msg "${green}Found x-ui.service.debian in extracted files, installing...${plain}" \
                            "${green}安装包中有 x-ui.service.debian，正在安装…${plain}"
                        if _install_xui_service_unit "x-ui.service.debian" "false"; then
                            service_installed=true
                        fi
                    fi
                    ;;
                arch | manjaro | parch)
                    if [ -f "x-ui.service.arch" ]; then
                        msg "${green}Found x-ui.service.arch in extracted files, installing...${plain}" \
                            "${green}安装包中有 x-ui.service.arch，正在安装…${plain}"
                        if _install_xui_service_unit "x-ui.service.arch" "false"; then
                            service_installed=true
                        fi
                    fi
                    ;;
                *)
                    if [ -f "x-ui.service.rhel" ]; then
                        msg "${green}Found x-ui.service.rhel in extracted files, installing...${plain}" \
                            "${green}安装包中有 x-ui.service.rhel，正在安装…${plain}"
                        if _install_xui_service_unit "x-ui.service.rhel" "false"; then
                            service_installed=true
                        fi
                    fi
                    ;;
            esac
        fi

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
            service_installed=true
        fi

        if [ "$service_installed" = true ]; then
            msg "${green}Setting up systemd unit...${plain}" "${green}正在设置 systemd 服务…${plain}"
            chown root:root ${xui_service}/x-ui.service > /dev/null 2>&1
            chmod 644 ${xui_service}/x-ui.service > /dev/null 2>&1
            systemctl daemon-reload
            systemctl enable x-ui
            systemctl restart x-ui
        else
            msg "${red}Failed to install x-ui.service file${plain}" "${red}x-ui.service 安装失败${plain}"
            exit 1
        fi
    fi

    msg "${green}Normx ${tag_version}${plain} installation finished, it is running now..." \
        "${green}Normx ${tag_version}${plain} 安装完成，正在运行"
    echo -e ""
    show_usage
}

msg "${green}Running...${plain}" "${green}开始运行…${plain}"
install_base
install_x-ui $1
