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

#Add some basic function here
function LOGD() {
    msg "${yellow}[DEG] $1 ${plain}" "${yellow}[提示] ${2-$1} ${plain}"
}

function LOGE() {
    msg "${red}[ERR] $1 ${plain}" "${red}[错误] ${2-$1} ${plain}"
}

function LOGI() {
    msg "${green}[INF] $1 ${plain}" "${green}[信息] ${2-$1} ${plain}"
}

function LOGW() {
    msg "${yellow}[WRN] $1 ${plain}" "${yellow}[警告] ${2-$1} ${plain}"
}

# Port helpers: detect listener and owning process (best effort)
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

# Simple helpers for domain/IP validation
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

# check root
[[ $EUID -ne 0 ]] && LOGE "ERROR: You must be root to run this script! \n" "请使用 root 权限运行此脚本\n" && exit 1

link_normx_command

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

os_version=""
os_version=$(grep "^VERSION_ID" /etc/os-release | cut -d '=' -f2 | tr -d '"' | tr -d '.')

running_in_docker="false"
if [[ -f /.dockerenv ]] || [[ "${XUI_IN_DOCKER}" == "true" ]]; then
    running_in_docker="true"
fi

# Declare Variables
if [[ "${running_in_docker}" == "true" ]]; then
    xui_folder="${XUI_MAIN_FOLDER:=/app}"
else
    xui_folder="${XUI_MAIN_FOLDER:=/usr/local/x-ui}"
fi
xui_service="${XUI_SERVICE:=/etc/systemd/system}"
ufw_rules_folder="/etc/ufw"
log_folder="${XUI_LOG_FOLDER:=/var/log/x-ui}"
mkdir -p "${log_folder}"
iplimit_log_path="${log_folder}/3xipl.log"
iplimit_banned_log_path="${log_folder}/3xipl-banned.log"

confirm() {
    # A full-width question mark already carries the space that follows it.
    local question="$1 "
    question="${question/%？ /？}"
    if [[ $# -gt 1 ]]; then
        echo && read -rp "${question}$(L "[Default $2]: " "[默认 $2]：")" temp
        if [[ "${temp}" == "" ]]; then
            temp=$2
        fi
    else
        read -rp "${question}$(L "[y/n]: " "[y/n]：")" temp
    fi
    if [[ "${temp}" == "y" || "${temp}" == "Y" ]]; then
        return 0
    else
        return 1
    fi
}

confirm_restart() {
    confirm "$(L "Restart the panel, Attention: Restarting the panel will also restart xray" \
        "重启面板？Xray 也会一起重启")" "y"
    if [[ $? == 0 ]]; then
        restart
    else
        show_menu
    fi
}

before_show_menu() {
    echo && echo -n -e "$(L "${yellow}Press enter to return to the main menu: ${plain}" \
        "${yellow}按回车返回主菜单：${plain}")" && read -r temp
    show_menu
}

install_panel() {
    bash <(curl -Ls https://raw.githubusercontent.com/Lruri-sc/normx/main/install.sh)
    if [[ $? == 0 ]]; then
        detect_language
        if [[ $# == 0 ]]; then
            start
        else
            start 0
        fi
    fi
}

# The image owns the panel files, so update.sh and install.sh must not replace them.
refuse_update_in_docker_image() {
    [[ "${XUI_IN_DOCKER:-}" == "true" ]] || return 1
    LOGE "This panel runs from a Docker image and cannot be updated in place." \
        "面板运行在 Docker 镜像中，无法直接更新"
    LOGI "Update the image and recreate the container on the host:" "请在宿主机上更新镜像并重新创建容器："
    LOGI "  docker compose pull && docker compose up -d"
    LOGI "or, if you build the image from the repository:" "如果镜像由仓库自行构建，请运行："
    LOGI "  git pull && docker compose up -d --build"
    if [[ $# == 0 ]]; then
        before_show_menu
    fi
    return 0
}

update() {
    refuse_update_in_docker_image "$@" && return 1
    confirm "$(L "This function will update all Normx components to the latest version, and the data will not be lost. Do you want to continue?" \
        "将更新 Normx 的全部组件到最新版本，数据不会丢失。是否继续？")" "y"
    if [[ $? != 0 ]]; then
        LOGI "Cancelled" "已取消"
        if [[ $# == 0 ]]; then
            before_show_menu
        fi
        return 0
    fi
    bash <(curl -Ls https://raw.githubusercontent.com/Lruri-sc/normx/main/update.sh)
    if [[ $? == 0 ]]; then
        detect_language
        LOGI "Update is complete, Panel has automatically restarted " "更新完成，面板已自动重启"
        before_show_menu
    fi
}

update_dev() {
    refuse_update_in_docker_image "$@" && return 1
    confirm "$(L "This will update Normx to the latest DEV commit (the rolling 'dev-latest' build, not a stable release). Your data is preserved. Continue?" \
        "将更新到最新的开发版（滚动构建 dev-latest，非稳定版），数据不会丢失。是否继续？")" "y"
    if [[ $? != 0 ]]; then
        LOGI "Cancelled" "已取消"
        if [[ $# == 0 ]]; then
            before_show_menu
        fi
        return 0
    fi
    # XUI_UPDATE_TAG tells update.sh to install the dev-latest pre-release
    # instead of the latest stable tag.
    XUI_UPDATE_TAG="dev-latest" bash <(curl -Ls https://raw.githubusercontent.com/Lruri-sc/normx/main/update.sh)
    if [[ $? == 0 ]]; then
        detect_language
        LOGI "Dev update is complete, Panel has automatically restarted " "已更新到开发版，面板已自动重启"
        before_show_menu
    fi
}

replace_xui_script() {
    local url="$1"
    local use_if_modified_since="$2"
    local temp_file="/usr/bin/x-ui-temp.$$"

    rm -f "$temp_file"
    if [[ "$use_if_modified_since" == "true" ]]; then
        curl -fLRo "$temp_file" -z /usr/bin/x-ui "$url"
    else
        curl -fLRo "$temp_file" "$url"
    fi
    if [[ $? != 0 ]]; then
        rm -f "$temp_file"
        return 1
    fi

    if [[ ! -s "$temp_file" ]]; then
        rm -f "$temp_file"
        # -z above means "not modified since /usr/bin/x-ui" rather than a
        # real failure, so an empty download here is success, not an error.
        [[ "$use_if_modified_since" == "true" ]] && return 0
        return 1
    fi

    mv -f "$temp_file" /usr/bin/x-ui
    if [[ $? != 0 ]]; then
        rm -f "$temp_file"
        return 1
    fi
    # The move already landed the new script; a transient chmod failure here
    # shouldn't make callers think the whole replace failed.
    chmod +x /usr/bin/x-ui
    return 0
}

# The menu must match the installed panel, so update it from that release's
# tag; fall back to main only when no script is published for the version.
installed_script_url() {
    local ver
    ver=$("${xui_folder}/x-ui" -v 2> /dev/null | tr -d '[:space:]')
    if [[ "$ver" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] && curl -fsIL -o /dev/null "https://raw.githubusercontent.com/Lruri-sc/normx/v${ver}/x-ui.sh"; then
        echo "https://raw.githubusercontent.com/Lruri-sc/normx/v${ver}/x-ui.sh"
    else
        msg "${yellow}No x-ui.sh published for the installed version (${ver:-unknown}), using main${plain}" \
            "${yellow}没有与已安装版本（${ver:-未知}）对应的 x-ui.sh，改用 main 分支的${plain}" >&2
        echo "https://raw.githubusercontent.com/Lruri-sc/normx/main/x-ui.sh"
    fi
}

update_menu() {
    msg "${yellow}Updating Menu${plain}" "${yellow}更新菜单${plain}"
    confirm "$(L "This function will update the menu to the latest changes." \
        "将把菜单更新到最新版本，是否继续？")" "y"
    if [[ $? != 0 ]]; then
        LOGI "Cancelled" "已取消"
        if [[ $# == 0 ]]; then
            before_show_menu
        fi
        return 0
    fi

    if replace_xui_script "$(installed_script_url)" "false"; then
        chmod +x ${xui_folder}/x-ui.sh
        msg "${green}Menu updated.${plain}" "${green}菜单已更新${plain}"
        exit 0
    else
        msg "${red}Failed to update the menu.${plain}" "${red}菜单更新失败${plain}"
        return 1
    fi
}

legacy_version() {
    refuse_update_in_docker_image "$@" && return 1
    echo -n "$(L "Enter the panel version (like 3.13.0):" "请输入面板版本（例如 3.13.0）：")"
    read -r tag_version

    if [ -z "$tag_version" ]; then
        msg "Panel version cannot be empty. Exiting." "版本号不能为空，已退出"
        exit 1
    fi
    if [[ ! "$tag_version" =~ ^[0-9]+\.[0-9]+\.[0-9]+([.-][0-9A-Za-z]+)*$ ]]; then
        msg "${red}Invalid panel version format: ${tag_version}${plain}" \
            "${red}版本号格式不正确：${tag_version}${plain}"
        exit 1
    fi

    msg "Downloading and installing panel version ${tag_version}..." "正在下载并安装版本 ${tag_version}…"
    bash <(curl -Ls "https://raw.githubusercontent.com/Lruri-sc/normx/v${tag_version}/install.sh") "v${tag_version}"
}

# Function to handle the deletion of the script file
delete_script() {
    local script
    # Run as normx, $0 is only the link to it.
    script=$(readlink -f -- "$0")
    ! owns_normx_command || rm -f /usr/bin/normx
    rm "$script"
    exit 1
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

uninstall() {
    confirm "$(L "Are you sure you want to uninstall the panel? xray will also uninstalled!" \
        "确定要卸载面板吗？Xray 也会一起卸载")" "n"
    if [[ $? != 0 ]]; then
        if [[ $# == 0 ]]; then
            show_menu
        fi
        return 0
    fi

    if [[ $release == "alpine" ]]; then
        rc-service x-ui stop
        rc-update del x-ui
        rm /etc/init.d/x-ui -f
    else
        if [[ -e /etc/systemd/system/3x-ui-pg-maintenance.timer || -e /etc/systemd/system/3x-ui-pg-maintenance.service ]]; then
            if [[ -f /usr/local/x-ui/scripts/install-postgres-maintenance.sh ]]; then
                bash /usr/local/x-ui/scripts/install-postgres-maintenance.sh --uninstall || return 1
            else
                msg "Remove PostgreSQL maintenance with its host installer before uninstalling Normx." \
                    "请先用宿主机上的安装脚本移除 PostgreSQL 自动维护，再卸载 Normx" >&2
                return 1
            fi
        fi
        systemctl stop x-ui
        systemctl disable x-ui
        rm ${xui_service}/x-ui.service -f
        # The sandbox drop-in generated by install.sh/update.sh lives beside the
        # unit; leaving it behind would keep an empty x-ui.service.d around and
        # silently re-apply on a later install of another unit of the same name.
        # Local drop-ins the operator added go with it, which is what an
        # uninstall is expected to do.
        rm -rf -- "${xui_service}/x-ui.service.d"
        systemctl daemon-reload
        systemctl reset-failed
    fi

    local panel_used_postgres="false"
    local db_env_file
    db_env_file="$(xui_env_file_path)"
    if [[ -r "$db_env_file" ]] && grep -q '^XUI_DB_TYPE=postgres' "$db_env_file"; then
        panel_used_postgres="true"
    fi

    rm /etc/x-ui/ -rf
    rm ${xui_folder}/ -rf
    rm -f "$db_env_file"

    if [[ "$panel_used_postgres" == "true" ]] && postgresql_installed; then
        purge_postgresql
    fi

    echo ""
    msg "Uninstalled Successfully.\n" "卸载完成\n"
    msg "If you need to install this panel again, you can use below command:" "如需重新安装，请运行："
    echo -e "${green}bash <(curl -Ls https://raw.githubusercontent.com/Lruri-sc/normx/main/install.sh)${plain}"
    echo ""
    # Trap the SIGTERM signal
    trap delete_script SIGTERM
    delete_script
}

reset_user() {
    confirm "$(L "Are you sure to reset the username and password of the panel?" \
        "确定要重置面板的用户名和密码吗？")" "n"
    if [[ $? != 0 ]]; then
        if [[ $# == 0 ]]; then
            show_menu
        fi
        return 0
    fi

    read -rp "$(L "Please set the login username [default is a random username]: " \
        "请设置登录用户名 [默认随机生成]：")" config_account
    [[ -z $config_account ]] && config_account=$(gen_random_string 10)
    read -rp "$(L "Please set the login password [default is a random password]: " \
        "请设置登录密码 [默认随机生成]：")" config_password
    [[ -z $config_password ]] && config_password=$(gen_random_string 18)

    read -rp "$(L "Do you want to disable currently configured two-factor authentication? (y/n): " \
        "是否关闭已设置的双重验证？(y/n)：")" twoFactorConfirm
    if [[ $twoFactorConfirm != "y" && $twoFactorConfirm != "Y" ]]; then
        ${xui_folder}/x-ui setting -username "${config_account}" -password "${config_password}" > /dev/null 2>&1
    else
        ${xui_folder}/x-ui setting -username "${config_account}" -password "${config_password}" -resetTwoFactor=true > /dev/null 2>&1
        msg "Two factor authentication has been disabled." "双重验证已关闭"
    fi

    msg "Panel login username has been reset to: ${green} ${config_account} ${plain}" \
        "面板登录用户名已重置为：${green}${config_account}${plain}"
    msg "Panel login password has been reset to: ${green} ${config_password} ${plain}" \
        "面板登录密码已重置为：${green}${config_password}${plain}"
    msg "${green} Please use the new login username and password to access the Normx panel. Also remember them! ${plain}" \
        "${green}请使用新的用户名和密码登录面板，并妥善保存${plain}"
    confirm_restart
}

gen_random_string() {
    local length="$1"
    openssl rand -base64 $((length * 2)) \
        | tr -dc 'a-zA-Z0-9' \
        | head -c "$length"
}

normalize_menu_webbasepath() {
    local path="$1" LC_ALL=C
    [[ "$path" =~ ^/?[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*/?$ ]] || return 1
    path="/${path#/}"
    printf '%s/\n' "${path%/}"
}

confirm_menu_webbasepath() {
    local answer question="$1 "
    question="${question/%？ /？}"
    while true; do
        IFS= read -rp "${question}$(L "(y/N): " "(y/N)：")" answer || return 1
        answer="${answer#"${answer%%[![:space:]]*}"}"
        answer="${answer%"${answer##*[![:space:]]}"}"
        case "$answer" in
            [yY] | [yY][eE][sS]) return 0 ;;
            [nN] | [nN][oO] | '') return 1 ;;
            *) msg 'Please answer yes or no (Enter defaults to No).' '请输入 y 或 n，直接回车表示否' >&2 ;;
        esac
    done
}

# The CLI can report database/getter errors with exit status zero. Require one
# absolute, normalized path record and reject reported getter failures as well.
read_menu_webbasepath() {
    local settings path
    settings=$(panel_raw setting -show 2>&1) || return 1
    path=$(awk '
        /^(Database initialization failed:|get .* failed, error info:)/ {failed = 1}
        /^webBasePath: / {count++; value = $0; sub(/^webBasePath: /, "", value)}
        END {if (failed || count != 1) exit 1; print value}
    ' <<< "$settings") || return 1
    [[ "$path" == /* && "$path" == */ ]] || return 1
    printf '%s\n' "$path"
}

reset_webbasepath() {
    msg "${yellow}Resetting Web Base Path${plain}" "${yellow}重置面板路径${plain}"
    if ! confirm_menu_webbasepath "$(L 'Are you sure you want to change the web base path?' \
        '确定要修改面板路径吗？')"; then
        msg "${yellow}Operation canceled.${plain}" "${yellow}已取消${plain}"
        return 0
    fi

    local selection config_webBasePath current_path saved_path settings_output
    msg 'Choose Web Base Path configuration:' '请选择设置方式：'
    msg '1. Generate a random Web Base Path' '1. 随机生成面板路径'
    msg '2. Set a custom Web Base Path' '2. 自定义面板路径'
    msg '0. Cancel' '0. 取消'
    while true; do
        if ! read -rp "$(L 'Please enter your selection [0-2]: ' '请输入选项 [0-2]：')" selection; then
            msg 'Operation canceled.' '已取消'
            return 0
        fi
        case "$selection" in
            1)
                if ! config_webBasePath=$(gen_random_string 18) || [[ ! "$config_webBasePath" =~ ^[A-Za-z0-9]{18}$ ]]; then
                    msg 'Failed to generate a random Web Base Path.' '无法随机生成面板路径' >&2
                    return 1
                fi
                config_webBasePath=$(normalize_menu_webbasepath "$config_webBasePath") || return 1
                break
                ;;
            2)
                while true; do
                    if ! IFS= read -rp "$(L 'Enter your custom Web Base Path: ' \
                        '请输入面板路径：')" config_webBasePath; then
                        msg 'Operation canceled.' '已取消'
                        return 0
                    fi
                    if config_webBasePath=$(normalize_menu_webbasepath "$config_webBasePath"); then
                        break
                    fi
                    msg 'Invalid Web Base Path. Use letters, digits, hyphens or underscores in nonempty segments separated by single slashes.' \
                        '路径格式不正确：每段只能包含字母、数字、连字符和下划线，段与段之间用一个 / 分隔' >&2
                done
                break
                ;;
            0) msg 'Operation canceled.' '已取消'; return 0 ;;
            *) msg 'Invalid selection. Choose 0, 1 or 2.' '选项无效，请输入 0、1 或 2' >&2 ;;
        esac
    done

    if ! current_path=$(read_menu_webbasepath); then
        msg 'Failed to read the current Web Base Path; no settings changed.' '无法读取当前的面板路径，设置未改动' >&2
        return 1
    fi
    if [[ "$current_path" == "$config_webBasePath" ]]; then
        msg 'No change is necessary; this Web Base Path is already configured.' '当前已经是这个路径，无需修改'
        return 0
    fi
    msg "Your Web Base Path will be: ${green}${config_webBasePath}${plain}" \
        "面板路径将改为：${green}${config_webBasePath}${plain}"
    if ! confirm_menu_webbasepath "$(L 'Apply this Web Base Path?' '确定使用这个路径吗？')"; then
        msg 'Operation canceled.' '已取消'
        return 0
    fi

    if ! settings_output=$(panel_raw setting -webBasePath "${config_webBasePath}" 2>&1) ||
        ! grep -Fxq 'Base URI path set successfully' <<< "$settings_output"; then
        panel_words <<< "$settings_output" >&2
        msg 'Failed to update the Web Base Path; the panel was not restarted.' '面板路径修改失败，面板未重启' >&2
        return 1
    fi
    if ! saved_path=$(read_menu_webbasepath) || [[ "$saved_path" != "$config_webBasePath" ]]; then
        msg 'Could not verify the saved Web Base Path; the panel was not restarted.' \
            '无法确认新路径是否已保存，面板未重启' >&2
        return 1
    fi
    msg 'Web Base Path updated successfully.' '面板路径已修改'
    msg "${green}Please use ${config_webBasePath} to access the panel.${plain}" \
        "${green}请通过 ${config_webBasePath} 访问面板${plain}"
    restart
}

reset_config() {
    confirm "$(L "Are you sure you want to reset all panel settings, Account data will not be lost, Username and password will not change" \
        "确定要重置全部面板设置吗？用户数据不会丢失，登录用户名和密码不变")" "n"
    if [[ $? != 0 ]]; then
        if [[ $# == 0 ]]; then
            show_menu
        fi
        return 0
    fi
    panel_cli setting -reset
    msg "All panel settings have been reset to default." "面板设置已全部恢复默认"
    restart
}

# Sets the caller's server_ip. Fails when the input ends: without a terminal, asking again
# would loop forever.
prompt_server_ipv4() {
    local answer
    while read -rp "$(L "Please enter your server's public IPv4 address: " \
        "请输入服务器的公网 IPv4 地址：")" answer; do
        answer="${answer// /}"
        if ip_ssl_ipv4 "$answer"; then
            server_ip="$answer"
            return 0
        fi
        LOGE "Invalid IPv4 address. Please try again." "IPv4 地址不正确，请重新输入"
    done
    echo ""
    LOGE "No server IP was given." "未填写服务器 IP"
    return 1
}

check_config() {
    local info=$(panel_raw setting -show)
    if [[ $? != 0 ]]; then
        LOGE "get current settings error, please check logs" "无法读取当前设置，请查看日志"
        show_menu
        return
    fi
    LOGI "${info}" "$(panel_words <<< "${info}")"

    local db_env_file
    db_env_file="$(xui_env_file_path)"
    if [[ -r "$db_env_file" ]] && grep -q '^XUI_DB_TYPE=postgres' "$db_env_file"; then
        local dsn
        dsn="$(grep -E '^XUI_DB_DSN=' "$db_env_file" | head -1 | cut -d= -f2-)"
        local dsn_safe
        dsn_safe="$(echo "$dsn" | sed -E 's|(://[^:/@]+:)[^@]+@|\1****@|')"
        msg "${green}Database: PostgreSQL — ${dsn_safe}${plain}" "${green}数据库：PostgreSQL（${dsn_safe}）${plain}"
    else
        msg "${green}Database: SQLite (/etc/x-ui/x-ui.db)${plain}" \
            "${green}数据库：SQLite（/etc/x-ui/x-ui.db）${plain}"
    fi

    local existing_webBasePath=$(echo "$info" | grep -Eo 'webBasePath: .+' | awk '{print $2}')
    local existing_port=$(echo "$info" | grep -Eo 'port: .+' | awk '{print $2}')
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
        msg "${yellow}Could not auto-detect server IP from any provider.${plain}" \
            "${yellow}无法自动获取服务器 IP${plain}"
        # The settings are still worth showing; only the host in the URL is left to the reader.
        prompt_server_ipv4 || server_ip="SERVER_IP"
    fi

    if [[ -n "$existing_cert" ]]; then
        local domain=$(basename "$(dirname "$existing_cert")")
        # The cert folder name is only the certificate's first domain. A
        # multidomain (SAN) certificate may be served under any name it covers,
        # so read the real names from the certificate itself (#5070).
        local cert_sans=""
        if [[ -f "$existing_cert" ]] && command -v openssl > /dev/null 2>&1; then
            cert_sans=$(openssl x509 -in "$existing_cert" -noout -ext subjectAltName 2> /dev/null \
                | grep -Eo 'DNS:[^,[:space:]]+' | cut -d: -f2)
            if [[ -n "$cert_sans" ]] && ! echo "$cert_sans" | grep -qx "$domain"; then
                domain=$(echo "$cert_sans" | head -n1)
            fi
        fi

        if [[ "$domain" =~ ^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$ ]]; then
            msg "${green}Access URL: https://${domain}:${existing_port}${existing_webBasePath}${plain}" \
                "${green}访问地址：https://${domain}:${existing_port}${existing_webBasePath}${plain}"
        else
            msg "${green}Access URL: https://${server_ip}:${existing_port}${existing_webBasePath}${plain}" \
                "${green}访问地址：https://${server_ip}:${existing_port}${existing_webBasePath}${plain}"
        fi
        if [[ -n "$cert_sans" && $(echo "$cert_sans" | wc -l) -gt 1 ]]; then
            local other_names
            other_names=$(echo "$cert_sans" | grep -vx "$domain" | tr '\n' ' ')
            msg "${yellow}The certificate also covers:${plain} ${other_names}" "${yellow}证书还包含：${plain}${other_names}"
        fi
    else
        msg "${red}⚠ WARNING: No SSL certificate configured!${plain}" "${red}⚠ 未配置 SSL 证书${plain}"
        msg "${yellow}You can get a Let's Encrypt certificate for your IP address (valid ~6 days, auto-renews).${plain}" \
            "${yellow}可以为服务器 IP 申请 Let's Encrypt 证书（有效期约 6 天，自动续期）${plain}"
        read -rp "$(L "Generate SSL certificate for IP now? [y/N]: " "现在为 IP 申请 SSL 证书吗？[y/N]：")" gen_ssl
        if [[ "$gen_ssl" == "y" || "$gen_ssl" == "Y" ]]; then
            stop 0 > /dev/null 2>&1
            ssl_cert_issue_for_ip
            if [[ $? -eq 0 ]]; then
                msg "${green}Access URL: https://${server_ip}:${existing_port}${existing_webBasePath}${plain}" \
                    "${green}访问地址：https://${server_ip}:${existing_port}${existing_webBasePath}${plain}"
                # ssl_cert_issue_for_ip already restarts the panel, but ensure it's running
                start 0 > /dev/null 2>&1
            else
                LOGE "IP certificate setup failed." "IP 证书设置失败"
                msg "${yellow}You can try again via main menu option 20 (SSL Certificate Management).${plain}" \
                    "${yellow}可稍后在主菜单第 20 项（SSL 证书管理）中重试${plain}"
                start 0 > /dev/null 2>&1
            fi
        else
            msg "${yellow}Access URL: http://${server_ip}:${existing_port}${existing_webBasePath}${plain}" \
                "${yellow}访问地址：http://${server_ip}:${existing_port}${existing_webBasePath}${plain}"
            msg "${yellow}For security, please configure SSL certificate using main menu option 20 (SSL Certificate Management)${plain}" \
                "${yellow}为安全起见，请在主菜单第 20 项（SSL 证书管理）中配置证书${plain}"
        fi
    fi
}

set_port() {
    echo -n "$(L "Enter port number[1-65535]: " "请输入端口 [1-65535]：")"
    read -r port
    if [[ -z "${port}" ]]; then
        LOGD "Cancelled" "已取消"
        before_show_menu
    else
        local output
        output=$(panel_raw setting -port "${port}" 2>&1)
        panel_words <<< "${output}"
        # The panel refuses a port one of its own inbounds listens on.
        if ! grep -Fxq "Port set successfully: ${port}" <<< "${output}"; then
            LOGE "The port was not changed." "端口未修改"
            before_show_menu
            return
        fi
        msg "The port is set, Please restart the panel now, and use the new port ${green}${port}${plain} to access web panel" \
            "端口已设置，请重启面板，之后通过新端口 ${green}${port}${plain} 访问"
        confirm_restart
    fi
}

start() {
    check_status
    if [[ $? == 0 ]]; then
        echo ""
        LOGI "Panel is running, No need to start again, If you need to restart, please select restart" \
            "面板已在运行，无需再次启动。如需重启，请选择重启"
    else
        if [[ "${running_in_docker}" == "true" ]]; then
            LOGE "Panel process is not running inside this container." "容器内的面板进程没有运行"
            LOGI "In Docker the panel is the container's main process. Restart the container to bring it back up:" \
                "在 Docker 中，面板是容器的主进程，重启容器即可恢复："
            LOGI "  docker restart <container_name>"
            if [[ $# == 0 ]]; then
                before_show_menu
            fi
            return 0
        fi
        if [[ $release == "alpine" ]]; then
            rc-service x-ui start
        else
            systemctl start x-ui
        fi
        sleep 2
        check_status
        if [[ $? == 0 ]]; then
            LOGI "Normx Started Successfully" "面板已启动"
        else
            LOGE "panel Failed to start, Probably because it takes longer than two seconds to start, Please check the log information later" \
                "面板启动失败，可能是启动时间超过两秒，请稍后查看日志"
        fi
    fi

    if [[ $# == 0 ]]; then
        before_show_menu
    fi
}

stop() {
    check_status
    if [[ $? == 1 ]]; then
        echo ""
        LOGI "Panel stopped, No need to stop again!" "面板已经停止，无需再次停止"
    else
        if [[ "${running_in_docker}" == "true" ]]; then
            LOGI "In Docker the panel runs as the container's main process." "在 Docker 中，面板是容器的主进程"
            LOGI "To stop it, stop the container from the host:" "请在宿主机上停止容器："
            LOGI "  docker stop <container_name>"
            if [[ $# == 0 ]]; then
                before_show_menu
            fi
            return 0
        fi
        if [[ $release == "alpine" ]]; then
            rc-service x-ui stop
        else
            systemctl stop x-ui
        fi
        sleep 2
        check_status
        if [[ $? == 1 ]]; then
            LOGI "Normx and xray stopped successfully" "面板和 Xray 已停止"
        else
            LOGE "Panel stop failed, Probably because the stop time exceeds two seconds, Please check the log information later" \
                "面板停止失败，可能是停止时间超过两秒，请稍后查看日志"
        fi
    fi

    if [[ $# == 0 ]]; then
        before_show_menu
    fi
}

restart() {
    if [[ "${running_in_docker}" == "true" ]]; then
        if signal_xui HUP; then
            sleep 1
            signal_xui USR1
            LOGI "Restart signal sent to the panel and xray-core." "已向面板和 Xray 发送重启信号"
        else
            LOGE "Could not find the running panel process to signal." "找不到正在运行的面板进程，无法发送信号"
        fi
        sleep 2
        check_status
        if [[ $? == 0 ]]; then
            LOGI "Normx and xray Restarted successfully" "面板和 Xray 已重启"
        else
            LOGE "Panel restart failed, Please check the log information later" "面板重启失败，请稍后查看日志"
        fi
        if [[ $# == 0 ]]; then
            before_show_menu
        fi
        return 0
    fi
    if [[ $release == "alpine" ]]; then
        rc-service x-ui restart
    else
        systemctl restart x-ui
    fi
    sleep 2
    check_status
    if [[ $? == 0 ]]; then
        LOGI "Normx and xray Restarted successfully" "面板和 Xray 已重启"
    else
        LOGE "Panel restart failed, Probably because it takes longer than two seconds to start, Please check the log information later" \
            "面板重启失败，可能是启动时间超过两秒，请稍后查看日志"
    fi
    if [[ $# == 0 ]]; then
        before_show_menu
    fi
}

restart_xray() {
    if [[ "${running_in_docker}" == "true" ]]; then
        if signal_xui USR1; then
            LOGI "xray-core Restart signal sent successfully, Please check the log information to confirm whether xray restarted successfully" \
                "已发送 Xray 重启信号，请查看日志确认是否重启成功"
        else
            LOGE "Could not find the running panel process to signal." "找不到正在运行的面板进程，无法发送信号"
        fi
        sleep 2
        show_xray_status
        if [[ $# == 0 ]]; then
            before_show_menu
        fi
        return 0
    fi
    if [[ $release == "alpine" ]]; then
        rc-service x-ui reload
    else
        systemctl reload x-ui
    fi
    LOGI "xray-core Restart signal sent successfully, Please check the log information to confirm whether xray restarted successfully" \
        "已发送 Xray 重启信号，请查看日志确认是否重启成功"
    sleep 2
    show_xray_status
    if [[ $# == 0 ]]; then
        before_show_menu
    fi
}

status() {
    if [[ "${running_in_docker}" == "true" ]]; then
        show_status
        if [[ $# == 0 ]]; then
            before_show_menu
        fi
        return 0
    fi
    if [[ $release == "alpine" ]]; then
        rc-service x-ui status
    else
        systemctl status x-ui -l
    fi
    if [[ $# == 0 ]]; then
        before_show_menu
    fi
}

enable() {
    if [[ "${running_in_docker}" == "true" ]]; then
        LOGI "Autostart is controlled by the Docker restart policy (e.g. 'restart: unless-stopped' in docker-compose.yml)." \
            "开机自启由 Docker 的重启策略决定（例如 docker-compose.yml 中的 restart: unless-stopped）"
        LOGI "There is no service to enable inside the container." "容器内没有可启用的服务"
        if [[ $# == 0 ]]; then
            before_show_menu
        fi
        return 0
    fi
    if [[ $release == "alpine" ]]; then
        rc-update add x-ui default
    else
        systemctl enable x-ui
    fi
    if [[ $? == 0 ]]; then
        LOGI "Normx Set to boot automatically on startup successfully" "已启用开机自启"
    else
        LOGE "Normx Failed to set Autostart" "开机自启启用失败"
    fi

    if [[ $# == 0 ]]; then
        before_show_menu
    fi
}

disable() {
    if [[ "${running_in_docker}" == "true" ]]; then
        LOGI "Autostart is controlled by the Docker restart policy (e.g. 'restart: unless-stopped' in docker-compose.yml)." \
            "开机自启由 Docker 的重启策略决定（例如 docker-compose.yml 中的 restart: unless-stopped）"
        LOGI "Set 'restart: no' for the container on the host to disable autostart." \
            "如需停用开机自启，请在宿主机上将该容器设为 restart: no"
        if [[ $# == 0 ]]; then
            before_show_menu
        fi
        return 0
    fi
    if [[ $release == "alpine" ]]; then
        rc-update del x-ui
    else
        systemctl disable x-ui
    fi
    if [[ $? == 0 ]]; then
        LOGI "Normx Autostart Cancelled successfully" "已停用开机自启"
    else
        LOGE "Normx Failed to cancel autostart" "开机自启停用失败"
    fi

    if [[ $# == 0 ]]; then
        before_show_menu
    fi
}

show_log() {
    if [[ $release == "alpine" ]]; then
        msg "${green}\t1.${plain} Debug Log" "${green}\t1.${plain} 调试日志"
        msg "${green}\t0.${plain} Back to Main Menu" "${green}\t0.${plain} 返回主菜单"
        read -rp "$(L "Choose an option: " "请输入选项：")" choice

        case "$choice" in
            0)
                show_menu
                ;;
            1)
                grep -F 'x-ui[' /var/log/messages
                if [[ $# == 0 ]]; then
                    before_show_menu
                fi
                ;;
            *)
                msg "${red}Invalid option. Please select a valid number.${plain}\n" \
                    "${red}选项无效，请输入正确的数字${plain}\n"
                show_log
                ;;
        esac
    else
        msg "${green}\t1.${plain} Debug Log" "${green}\t1.${plain} 调试日志"
        msg "${green}\t2.${plain} Clear All logs" "${green}\t2.${plain} 清空全部日志"
        msg "${green}\t0.${plain} Back to Main Menu" "${green}\t0.${plain} 返回主菜单"
        read -rp "$(L "Choose an option: " "请输入选项：")" choice

        case "$choice" in
            0)
                show_menu
                ;;
            1)
                journalctl -u x-ui -e --no-pager -f -p debug
                if [[ $# == 0 ]]; then
                    before_show_menu
                fi
                ;;
            2)
                sudo journalctl --rotate
                sudo journalctl --vacuum-time=1s
                msg "All Logs cleared." "日志已清空"
                restart
                ;;
            *)
                msg "${red}Invalid option. Please select a valid number.${plain}\n" \
                    "${red}选项无效，请输入正确的数字${plain}\n"
                show_log
                ;;
        esac
    fi
}

bbr_menu() {
    msg "${green}\t1.${plain} Enable BBR" "${green}\t1.${plain} 启用 BBR"
    msg "${green}\t2.${plain} Disable BBR" "${green}\t2.${plain} 停用 BBR"
    msg "${green}\t0.${plain} Back to Main Menu" "${green}\t0.${plain} 返回主菜单"
    read -rp "$(L "Choose an option: " "请输入选项：")" choice
    case "$choice" in
        0)
            show_menu
            ;;
        1)
            enable_bbr
            bbr_menu
            ;;
        2)
            disable_bbr
            bbr_menu
            ;;
        *)
            msg "${red}Invalid option. Please select a valid number.${plain}\n" \
                "${red}选项无效，请输入正确的数字${plain}\n"
            bbr_menu
            ;;
    esac
}

disable_bbr() {

    if [[ $(sysctl -n net.ipv4.tcp_congestion_control) != "bbr" ]] || [[ ! $(sysctl -n net.core.default_qdisc) =~ ^(fq|cake)$ ]]; then
        msg "${yellow}BBR is not currently enabled.${plain}" "${yellow}BBR 未启用${plain}"
        before_show_menu
    fi

    if [ -f "/etc/sysctl.d/99-bbr-x-ui.conf" ]; then
        old_settings=$(head -1 /etc/sysctl.d/99-bbr-x-ui.conf | tr -d '#')
        # sysctl -w already restores the live values, so no `sysctl --system`
        # afterwards — it would re-apply every sysctl file on the host and
        # surface unrelated errors from the distro's own defaults (see issue #5160)
        sysctl -w net.core.default_qdisc="${old_settings%:*}"
        sysctl -w net.ipv4.tcp_congestion_control="${old_settings#*:}"
        rm /etc/sysctl.d/99-bbr-x-ui.conf
    else
        # Replace BBR with CUBIC configurations
        if [ -f "/etc/sysctl.conf" ]; then
            sed -i 's/net.core.default_qdisc=fq/net.core.default_qdisc=pfifo_fast/' /etc/sysctl.conf
            sed -i 's/net.ipv4.tcp_congestion_control=bbr/net.ipv4.tcp_congestion_control=cubic/' /etc/sysctl.conf
            sysctl -p
        fi
    fi

    if [[ $(sysctl -n net.ipv4.tcp_congestion_control) != "bbr" ]]; then
        msg "${green}BBR has been replaced with CUBIC successfully.${plain}" "${green}已从 BBR 切换为 CUBIC${plain}"
    else
        msg "${red}Failed to replace BBR with CUBIC. Please check your system configuration.${plain}" \
            "${red}从 BBR 切换为 CUBIC 失败，请检查系统配置${plain}"
    fi
}

enable_bbr() {
    if [[ $(sysctl -n net.ipv4.tcp_congestion_control) == "bbr" ]] && [[ $(sysctl -n net.core.default_qdisc) =~ ^(fq|cake)$ ]]; then
        msg "${green}BBR is already enabled!${plain}" "${green}BBR 已经启用${plain}"
        before_show_menu
    fi

    # Enable BBR
    if [ -d "/etc/sysctl.d/" ]; then
        {
            echo "#$(sysctl -n net.core.default_qdisc):$(sysctl -n net.ipv4.tcp_congestion_control)"
            echo "net.core.default_qdisc = fq"
            echo "net.ipv4.tcp_congestion_control = bbr"
        } > "/etc/sysctl.d/99-bbr-x-ui.conf"
        if [ -f "/etc/sysctl.conf" ]; then
            # Backup old settings from sysctl.conf, if any
            sed -i 's/^net.core.default_qdisc/# &/' /etc/sysctl.conf
            sed -i 's/^net.ipv4.tcp_congestion_control/# &/' /etc/sysctl.conf
        fi
        # Apply only our config file; `sysctl --system` would re-apply every
        # sysctl file on the host and surface unrelated errors from the distro's
        # own defaults (see issue #5160)
        sysctl -p /etc/sysctl.d/99-bbr-x-ui.conf
    else
        sed -i '/net.core.default_qdisc/d' /etc/sysctl.conf
        sed -i '/net.ipv4.tcp_congestion_control/d' /etc/sysctl.conf
        echo "net.core.default_qdisc=fq" | tee -a /etc/sysctl.conf
        echo "net.ipv4.tcp_congestion_control=bbr" | tee -a /etc/sysctl.conf
        sysctl -p
    fi

    # Verify that BBR is enabled
    if [[ $(sysctl -n net.ipv4.tcp_congestion_control) == "bbr" ]]; then
        msg "${green}BBR has been enabled successfully.${plain}" "${green}BBR 已启用${plain}"
    else
        msg "${red}Failed to enable BBR. Please check your system configuration.${plain}" \
            "${red}BBR 启用失败，请检查系统配置${plain}"
    fi
}

update_shell() {
    if replace_xui_script "$(installed_script_url)" "true"; then
        LOGI "Upgrade script succeeded, Please rerun the script" "菜单脚本已更新，请重新运行"
        before_show_menu
    else
        echo ""
        LOGE "Failed to download script, Please check whether the machine can connect Github" \
            "脚本下载失败，请检查服务器能否访问 GitHub"
        before_show_menu
    fi
}

xui_pid() {
    ps -ef 2> /dev/null | grep -F "${xui_folder}/x-ui" | grep -v grep | awk 'NR==1 {print $1}'
}

signal_xui() {
    local sig="$1" pid
    pid="$(xui_pid)"
    if [[ -z "${pid}" ]]; then
        return 1
    fi
    kill -"${sig}" "${pid}" 2> /dev/null
}

# 0: running, 1: not running, 2: not installed
check_status() {
    if [[ "${running_in_docker}" == "true" ]]; then
        if [[ ! -x "${xui_folder}/x-ui" ]]; then
            return 2
        fi
        if [[ -n "$(xui_pid)" ]]; then
            return 0
        else
            return 1
        fi
    fi
    if [[ $release == "alpine" ]]; then
        if [[ ! -f /etc/init.d/x-ui ]]; then
            return 2
        fi
        if [[ $(rc-service x-ui status | grep -F 'status: started' -c) == 1 ]]; then
            return 0
        else
            return 1
        fi
    else
        if [[ ! -f ${xui_service}/x-ui.service ]]; then
            return 2
        fi
        temp=$(systemctl show --property=SubState x-ui)
        temp=${temp#SubState=}
        if [[ "${temp}" == "running" ]]; then
            return 0
        else
            return 1
        fi
    fi
}

check_enabled() {
    if [[ $release == "alpine" ]]; then
        if [[ $(rc-update show | grep -F 'x-ui' | grep default -c) == 1 ]]; then
            return 0
        else
            return 1
        fi
    else
        temp=$(systemctl is-enabled x-ui)
        if [[ "${temp}" == "enabled" ]]; then
            return 0
        else
            return 1
        fi
    fi
}

check_uninstall() {
    check_status
    if [[ $? != 2 ]]; then
        echo ""
        LOGE "Panel installed, Please do not reinstall" "面板已安装，无需重复安装"
        if [[ $# == 0 ]]; then
            before_show_menu
        fi
        return 1
    else
        return 0
    fi
}

check_install() {
    check_status
    if [[ $? == 2 ]]; then
        echo ""
        LOGE "Please install the panel first" "请先安装面板"
        if [[ $# == 0 ]]; then
            before_show_menu
        fi
        return 1
    else
        return 0
    fi
}

show_status() {
    check_status
    case $? in
        0)
            msg "Panel state: ${green}Running${plain}" "面板状态：${green}运行中${plain}"
            show_enable_status
            ;;
        1)
            msg "Panel state: ${yellow}Not Running${plain}" "面板状态：${yellow}未运行${plain}"
            show_enable_status
            ;;
        2)
            msg "Panel state: ${red}Not Installed${plain}" "面板状态：${red}未安装${plain}"
            ;;
    esac
    show_xray_status
    show_mtproto_status
}

show_enable_status() {
    if [[ "${running_in_docker}" == "true" ]]; then
        msg "Start automatically: ${green}Managed by Docker${plain}" "开机自启：${green}由 Docker 管理${plain}"
        return
    fi
    check_enabled
    if [[ $? == 0 ]]; then
        msg "Start automatically: ${green}Yes${plain}" "开机自启：${green}已启用${plain}"
    else
        msg "Start automatically: ${red}No${plain}" "开机自启：${red}未启用${plain}"
    fi
}

check_xray_status() {
    count=$(ps -ef | grep "xray-linux" | grep -v "grep" | wc -l)
    if [[ count -ne 0 ]]; then
        return 0
    else
        return 1
    fi
}

show_xray_status() {
    check_xray_status
    if [[ $? == 0 ]]; then
        msg "xray state: ${green}Running${plain}" "Xray 状态：${green}运行中${plain}"
    else
        msg "xray state: ${red}Not Running${plain}" "Xray 状态：${red}未运行${plain}"
    fi
}

# show_mtproto_status reports each mtproto inbound's mtg sidecar (one process per
# inbound, run outside xray). Silent when no mtproto inbound is configured.
show_mtproto_status() {
    local cfg_dir="${xui_folder}/bin/mtproto"
    local cfgs=()
    if [[ -d "${cfg_dir}" ]]; then
        for f in "${cfg_dir}"/mtg-*.toml; do
            [[ -e "$f" ]] && cfgs+=("$f")
        done
    fi
    [[ ${#cfgs[@]} -eq 0 ]] && return

    local running
    running=$(ps -ef | grep "mtg-linux" | grep -v "grep" | grep -oE 'mtg-[0-9]+\.toml')
    for f in "${cfgs[@]}"; do
        local name id bind
        name=$(basename "$f")
        id=$(echo "${name}" | sed -E 's/mtg-([0-9]+)\.toml/\1/')
        bind=$(grep -E '^[[:space:]]*bind-to' "$f" | head -1 | cut -d'"' -f2)
        if echo "${running}" | grep -qx "${name}"; then
            msg "mtproto inbound ${id} (${bind}): ${green}Running${plain}" \
                "MTProto 入站 ${id}（${bind}）：${green}运行中${plain}"
        else
            msg "mtproto inbound ${id} (${bind}): ${red}Not Running${plain}" \
                "MTProto 入站 ${id}（${bind}）：${red}未运行${plain}"
        fi
    done
}

firewall_menu() {
    msg "${green}\t1.${plain} ${green}Install${plain} Firewall" "${green}\t1.${plain} ${green}安装${plain}防火墙"
    msg "${green}\t2.${plain} Port List [numbered]" "${green}\t2.${plain} 端口列表（带编号）"
    msg "${green}\t3.${plain} ${green}Open${plain} Ports" "${green}\t3.${plain} ${green}开放${plain}端口"
    msg "${green}\t4.${plain} ${red}Delete${plain} Ports from List" \
        "${green}\t4.${plain} 从列表中${red}删除${plain}端口"
    msg "${green}\t5.${plain} ${green}Enable${plain} Firewall" "${green}\t5.${plain} ${green}启用${plain}防火墙"
    msg "${green}\t6.${plain} ${red}Disable${plain} Firewall" "${green}\t6.${plain} ${red}停用${plain}防火墙"
    msg "${green}\t7.${plain} Firewall Status" "${green}\t7.${plain} 防火墙状态"
    msg "${green}\t8.${plain} Allow/Block Ping (ICMP)" "${green}\t8.${plain} 允许/禁止 Ping（ICMP）"
    msg "${green}\t0.${plain} Back to Main Menu" "${green}\t0.${plain} 返回主菜单"
    read -rp "$(L "Choose an option: " "请输入选项：")" choice
    case "$choice" in
        0)
            show_menu
            ;;
        1)
            install_firewall
            firewall_menu
            ;;
        2)
            ufw status numbered
            firewall_menu
            ;;
        3)
            open_ports
            firewall_menu
            ;;
        4)
            delete_ports
            firewall_menu
            ;;
        5)
            ufw enable
            firewall_menu
            ;;
        6)
            ufw disable
            firewall_menu
            ;;
        7)
            ufw status verbose
            firewall_menu
            ;;
        8)
            toggle_ping
            firewall_menu
            ;;
        *)
            msg "${red}Invalid option. Please select a valid number.${plain}\n" \
                "${red}选项无效，请输入正确的数字${plain}\n"
            firewall_menu
            ;;
    esac
}

install_firewall() {
    if ! command -v ufw &> /dev/null; then
        msg "ufw firewall is not installed. Installing now..." "未安装 ufw 防火墙，正在安装…"
        apt-get update
        apt-get install -y ufw
    else
        msg "ufw firewall is already installed" "ufw 防火墙已安装"
    fi

    # Check if the firewall is inactive
    if ufw status | grep -q "Status: active"; then
        msg "Firewall is already active" "防火墙已经启用"
    else
        msg "Activating firewall..." "正在启用防火墙…"
        # Open the necessary ports
        ufw allow ssh
        ufw allow http
        ufw allow https
        ufw allow 2053/tcp #webPort
        ufw allow 2096/tcp #subport

        # Enable the firewall
        ufw --force enable
    fi
}

open_ports() {
    # Prompt the user to enter the ports they want to open
    read -rp "$(L "Enter the ports you want to open (e.g. 80,443,2053 or range 400-500): " \
        "请输入要开放的端口（例如 80,443,2053，或范围 400-500）：")" ports

    # Check if the input is valid
    if ! [[ $ports =~ ^([0-9]+|[0-9]+-[0-9]+)(,([0-9]+|[0-9]+-[0-9]+))*$ ]]; then
        msg "Error: Invalid input. Please enter a comma-separated list of ports or a range of ports (e.g. 80,443,2053 or 400-500)." \
            "输入有误，请用逗号分隔多个端口，或填写端口范围（例如 80,443,2053 或 400-500）" >&2
        exit 1
    fi

    # Open the specified ports using ufw
    IFS=',' read -ra PORT_LIST <<< "$ports"
    for port in "${PORT_LIST[@]}"; do
        if [[ $port == *-* ]]; then
            # Split the range into start and end ports
            start_port=$(echo $port | cut -d'-' -f1)
            end_port=$(echo $port | cut -d'-' -f2)
            # Open the port range
            ufw allow $start_port:$end_port/tcp
            ufw allow $start_port:$end_port/udp
        else
            # Open the single port
            ufw allow "$port"
        fi
    done

    # Confirm that the ports are opened
    msg "Opened the specified ports:" "已开放以下端口："
    for port in "${PORT_LIST[@]}"; do
        if [[ $port == *-* ]]; then
            start_port=$(echo $port | cut -d'-' -f1)
            end_port=$(echo $port | cut -d'-' -f2)
            # Check if the port range has been successfully opened
            (ufw status | grep -q "$start_port:$end_port") && echo "$start_port-$end_port"
        else
            # Check if the individual port has been successfully opened
            (ufw status | grep -q "$port") && echo "$port"
        fi
    done
}

delete_ports() {
    # Display current rules with numbers
    msg "Current UFW rules:" "当前 UFW 规则："
    ufw status numbered

    # Ask the user how they want to delete rules
    msg "Do you want to delete rules by:" "请选择删除规则的方式："
    msg "1) Rule numbers" "1) 按规则编号"
    msg "2) Ports" "2) 按端口"
    read -rp "$(L "Enter your choice (1 or 2): " "请输入选项（1 或 2）：")" choice

    if [[ $choice -eq 1 ]]; then
        # Deleting by rule numbers
        read -rp "$(L "Enter the rule numbers you want to delete (1, 2, etc.): " \
            "请输入要删除的规则编号（例如 1,2）：")" rule_numbers

        # Validate the input
        if ! [[ $rule_numbers =~ ^([0-9]+)(,[0-9]+)*$ ]]; then
            msg "Error: Invalid input. Please enter a comma-separated list of rule numbers." \
                "输入有误，请用逗号分隔多个规则编号" >&2
            exit 1
        fi

        # Split numbers into an array
        IFS=',' read -ra RULE_NUMBERS <<< "$rule_numbers"
        for rule_number in "${RULE_NUMBERS[@]}"; do
            # Delete the rule by number
            ufw delete "$rule_number" || msg "Failed to delete rule number $rule_number" "规则 $rule_number 删除失败"
        done

        msg "Selected rules have been deleted." "已删除所选规则"

    elif [[ $choice -eq 2 ]]; then
        # Deleting by ports
        read -rp "$(L "Enter the ports you want to delete (e.g. 80,443,2053 or range 400-500): " \
            "请输入要删除的端口（例如 80,443,2053，或范围 400-500）：")" ports

        # Validate the input
        if ! [[ $ports =~ ^([0-9]+|[0-9]+-[0-9]+)(,([0-9]+|[0-9]+-[0-9]+))*$ ]]; then
            msg "Error: Invalid input. Please enter a comma-separated list of ports or a range of ports (e.g. 80,443,2053 or 400-500)." \
                "输入有误，请用逗号分隔多个端口，或填写端口范围（例如 80,443,2053 或 400-500）" >&2
            exit 1
        fi

        # Split ports into an array
        IFS=',' read -ra PORT_LIST <<< "$ports"
        for port in "${PORT_LIST[@]}"; do
            if [[ $port == *-* ]]; then
                # Split the port range
                start_port=$(echo $port | cut -d'-' -f1)
                end_port=$(echo $port | cut -d'-' -f2)
                # Delete the port range
                ufw delete allow $start_port:$end_port/tcp
                ufw delete allow $start_port:$end_port/udp
            else
                # Delete a single port
                ufw delete allow "$port"
            fi
        done

        # Confirmation of deletion
        msg "Deleted the specified ports:" "已删除以下端口："
        for port in "${PORT_LIST[@]}"; do
            if [[ $port == *-* ]]; then
                start_port=$(echo $port | cut -d'-' -f1)
                end_port=$(echo $port | cut -d'-' -f2)
                # Check if the port range has been deleted
                (ufw status | grep -q "$start_port:$end_port") || echo "$start_port-$end_port"
            else
                # Check if the individual port has been deleted
                (ufw status | grep -q "$port") || echo "$port"
            fi
        done
    else
        msg "${red}Error:${plain} Invalid choice. Please enter 1 or 2." "${red}输入有误${plain}，请输入 1 或 2" >&2
        exit 1
    fi
}

# ufw has no command for ping: the echo-request rules in its before.rules
# files accept it, so toggling ping flips their target between ACCEPT and DROP.
ufw_ping_rule() {
    case "$1" in
        before.rules) echo "-A ufw-before-input -p icmp --icmp-type echo-request -j" ;;
        before6.rules) echo "-A ufw6-before-input -p icmpv6 --icmpv6-type echo-request -j" ;;
    esac
}

# Prints ACCEPT or DROP for the echo-request rule in the given rules file.
ufw_ping_target() {
    local rule
    rule=$(ufw_ping_rule "$1")
    grep -E "^${rule} (ACCEPT|DROP)[[:space:]]*$" "${ufw_rules_folder}/$1" 2>/dev/null | head -n 1 | awk '{print $NF}'
}

toggle_ping() {
    if ! command -v ufw &>/dev/null || [[ ! -f "${ufw_rules_folder}/before.rules" ]]; then
        LOGE "ufw is not installed. Install the firewall first (option 1)." "未安装 ufw，请先安装防火墙（第 1 项）"
        return 1
    fi
    local current
    current=$(ufw_ping_target before.rules)
    if [[ -z "${current}" ]]; then
        LOGE "No echo-request rule found in ${ufw_rules_folder}/before.rules, so it was left unchanged." \
            "${ufw_rules_folder}/before.rules 中没有 echo-request 规则，未作改动"
        return 1
    fi

    local target
    if [[ "${current}" == "ACCEPT" ]]; then
        msg "The server currently answers ping." "服务器当前允许 Ping"
        confirm "$(L "Block ping (ICMP echo requests) on IPv4 and IPv6?" \
            "是否禁止 Ping（IPv4 和 IPv6 的 ICMP 回显请求）？")" "n" || return 0
        target="DROP"
    else
        msg "The server currently ignores ping." "服务器当前禁止 Ping"
        confirm "$(L "Allow ping (ICMP echo requests) on IPv4 and IPv6?" \
            "是否允许 Ping（IPv4 和 IPv6 的 ICMP 回显请求）？")" "n" || return 0
        target="ACCEPT"
    fi

    local file rule failed=0
    for file in before.rules before6.rules; do
        [[ -f "${ufw_rules_folder}/${file}" ]] || continue
        rule=$(ufw_ping_rule "${file}")
        # -i.bak, not a bare -i: BSD sed takes the argument after -i as the backup suffix.
        sed -E -i.bak "s/^(${rule}) (ACCEPT|DROP)([[:space:]]*)$/\1 ${target}\3/" "${ufw_rules_folder}/${file}"
        rm -f "${ufw_rules_folder}/${file}.bak"
        if [[ "$(ufw_ping_target "${file}")" != "${target}" ]]; then
            LOGE "Could not update the echo-request rule in ${ufw_rules_folder}/${file}." \
                "无法更新 ${ufw_rules_folder}/${file} 中的 echo-request 规则"
            failed=1
        fi
    done

    # ufw translates its status line, so read it in the C locale.
    if grep -q "Status: active" <<<"$(LC_ALL=C ufw status)"; then
        if ! ufw reload; then
            LOGE "ufw reload failed. The rules files are updated, but the running firewall still uses the old rule." \
                "ufw 重新加载失败。规则文件已更新，但防火墙仍在使用旧规则"
            return 1
        fi
    else
        msg "The firewall is not active, so the change applies once it is enabled." \
            "防火墙未启用，该更改将在启用后生效"
    fi
    [[ ${failed} == 0 ]] || return 1
    if [[ "${target}" == "DROP" ]]; then
        LOGI "Ping is now blocked." "已禁止 Ping"
    else
        LOGI "Ping is now allowed." "已允许 Ping"
    fi
}

update_all_geofiles() {
    local failed=0
    update_geofiles "main" || failed=1
    update_geofiles "IR" || failed=1
    update_geofiles "RU" || failed=1
    return $failed
}

update_geofiles() {
    case "${1}" in
        "main")
            dat_files=(geoip geosite)
            dat_source="Loyalsoldier/v2ray-rules-dat"
            ;;
        "IR")
            dat_files=(geoip_IR geosite_IR)
            dat_source="FDeghy/Iran-v2ray-rules"
            ;;
        "RU")
            dat_files=(geoip_RU geosite_RU)
            dat_source="runetfreedom/russia-v2ray-rules-dat"
            ;;
        *)
            msg "${red}update_geofiles: unknown dataset '${1}'${plain}" \
                "${red}update_geofiles：未知的数据集 ${1}${plain}"
            return 1
            ;;
    esac
    local failed=0 http_code
    for dat in "${dat_files[@]}"; do
        # Remove suffix for remote filename (e.g., geoip_IR -> geoip)
        remote_file="${dat%%_*}"
        local dest="${xui_folder}/bin/${dat}.dat"
        local temp_file="${dest}.tmp.$$"
        rm -f "$temp_file"
        # -z (against the live file, not the temp file) skips the download
        # (server answers 304) when the local copy is already current.
        http_code=$(curl -sSfLRo "$temp_file" -z "$dest" -w '%{http_code}' \
            https://github.com/${dat_source}/releases/latest/download/${remote_file}.dat)
        if [[ $? -ne 0 ]]; then
            msg "${red}${dat}.dat: download failed${plain}" "${red}${dat}.dat：下载失败${plain}"
            rm -f "$temp_file"
            failed=1
        elif [[ "$http_code" == "304" ]]; then
            msg "${dat}.dat: already up to date" "${dat}.dat：已是最新"
            rm -f "$temp_file"
        elif [[ ! -s "$temp_file" ]]; then
            msg "${red}${dat}.dat: downloaded file is empty${plain}" "${red}${dat}.dat：下载的文件为空${plain}"
            rm -f "$temp_file"
            failed=1
        else
            mv -f "$temp_file" "$dest"
            if [[ $? -ne 0 ]]; then
                msg "${red}${dat}.dat: failed to install${plain}" "${red}${dat}.dat：安装失败${plain}"
                rm -f "$temp_file"
                failed=1
            else
                msg "${green}${dat}.dat: updated${plain}" "${green}${dat}.dat：已更新${plain}"
                geo_updated=1
            fi
        fi
    done
    return $failed
}

run_geo_update() {
    local name="$1"
    shift
    geo_updated=0
    "$@"
    if [[ $? -ne 0 ]]; then
        msg "${red}Some ${name} could not be updated. Check the errors above.${plain}" \
            "${red}${name}未能全部更新，请查看上面的错误${plain}"
    elif [[ $geo_updated -eq 1 ]]; then
        msg "${green}${name} have been updated successfully!${plain}" "${green}${name}已更新${plain}"
        restart
    else
        msg "${green}${name} are already up to date, restart is not needed.${plain}" \
            "${green}${name}已是最新，无需重启${plain}"
    fi
}

update_geo() {
    echo -e "${green}\t1.${plain} Loyalsoldier (geoip.dat, geosite.dat)"
    echo -e "${green}\t2.${plain} FDeghy (geoip_IR.dat, geosite_IR.dat)"
    echo -e "${green}\t3.${plain} runetfreedom (geoip_RU.dat, geosite_RU.dat)"
    msg "${green}\t4.${plain} All" "${green}\t4.${plain} 全部"
    msg "${green}\t0.${plain} Back to Main Menu" "${green}\t0.${plain} 返回主菜单"
    read -rp "$(L "Choose an option: " "请输入选项：")" choice

    case "$choice" in
        0)
            show_menu
            ;;
        1)
            run_geo_update "$(L "Loyalsoldier datasets" "Loyalsoldier 数据集")" update_geofiles "main"
            ;;
        2)
            run_geo_update "$(L "FDeghy datasets" "FDeghy 数据集")" update_geofiles "IR"
            ;;
        3)
            run_geo_update "$(L "runetfreedom datasets" "runetfreedom 数据集")" update_geofiles "RU"
            ;;
        4)
            run_geo_update "$(L "geo files" "Geo 数据")" update_all_geofiles
            ;;
        *)
            msg "${red}Invalid option. Please select a valid number.${plain}\n" \
                "${red}选项无效，请输入正确的数字${plain}\n"
            update_geo
            ;;
    esac

    before_show_menu
}

install_acme() {
    # Check if acme.sh is already installed
    if command -v ~/.acme.sh/acme.sh &> /dev/null; then
        LOGI "acme.sh is already installed." "acme.sh 已经安装"
        return 0
    fi

    LOGI "Installing acme.sh..." "正在安装 acme.sh…"
    cd ~ || return 1 # Ensure you can change to the home directory

    curl -s https://get.acme.sh | sh
    if [ $? -ne 0 ]; then
        LOGE "Installation of acme.sh failed." "acme.sh 安装失败"
        return 1
    else
        LOGI "Installation of acme.sh succeeded." "acme.sh 安装完成"
    fi

    return 0
}

ssl_cert_issue_main() {
    msg "${green}\t1.${plain} Get SSL (Domain)" "${green}\t1.${plain} 申请证书（域名）"
    msg "${green}\t2.${plain} Revoke & Remove" "${green}\t2.${plain} 吊销并删除证书"
    msg "${green}\t3.${plain} Force Renew" "${green}\t3.${plain} 强制续期"
    msg "${green}\t4.${plain} Show Existing Domains" "${green}\t4.${plain} 查看已有域名"
    msg "${green}\t5.${plain} Set Cert paths for the panel" "${green}\t5.${plain} 设置面板的证书路径"
    msg "${green}\t6.${plain} Get SSL for IP Address (6-day cert, auto-renews)" \
        "${green}\t6.${plain} 申请证书（IP 地址，有效期 6 天，自动续期）"
    msg "${green}\t0.${plain} Back to Main Menu" "${green}\t0.${plain} 返回主菜单"

    read -rp "$(L "Choose an option: " "请输入选项：")" choice
    case "$choice" in
        0)
            show_menu
            ;;
        1)
            ssl_cert_issue
            ssl_cert_issue_main
            ;;
        2)
            local domains=$(find /root/cert/ -mindepth 1 -maxdepth 1 -type d -exec basename {} \; 2> /dev/null)
            if [ -z "$domains" ]; then
                msg "No certificates found to revoke." "没有可吊销的证书"
            else
                msg "Existing domains:" "已有域名："
                echo "$domains"
                read -rp "$(L "Please enter a domain from the list to revoke and remove the certificate: " \
                    "请输入要吊销并删除证书的域名：")" domain
                if [[ -n "$domain" ]] && printf '%s\n' "$domains" | grep -Fxq -- "$domain"; then
                    # The IP-cert flow (option 6) stores files under /root/cert/ip, but acme.sh
                    # tracks the cert under the actual IP address(es). Resolve those so renewal
                    # state is torn down too; otherwise the acme.sh cron re-creates the deleted cert.
                    local acme_ids="${domain}"
                    if [[ "${domain}" == "ip" && -f /root/cert/ip/.xui-ip-ssl/current/config ]]; then
                        if ! ip_ssl_revoke_managed /root/cert/ip; then
                            LOGE "Could not remove the managed IP certificate." "无法删除 IP 证书"
                            return 1
                        fi
                        acme_ids=''
                    elif [[ "${domain}" == "ip" ]]; then
                        acme_ids=$(~/.acme.sh/acme.sh --list 2> /dev/null | awk 'NR>1 {print $1}' | grep -E '^([0-9]{1,3}\.){3}[0-9]{1,3}$|:')
                    fi
                    for id in ${acme_ids}; do
                        [[ -n "${id}" ]] || continue
                        # Best-effort revoke at the CA, then drop acme.sh renewal tracking.
                        ~/.acme.sh/acme.sh --revoke -d "${id}" 2> /dev/null
                        ~/.acme.sh/acme.sh --remove -d "${id}" 2> /dev/null
                        # --remove leaves the cert files on disk, so delete the state dirs (RSA + ECC).
                        rm -rf -- ~/.acme.sh/"${id}" ~/.acme.sh/"${id}_ecc"
                    done
                    # Delete the local certificate files for this domain.
                    if [[ "${domain}" != "ip" || ! -d /root/cert/ip/.xui-ip-ssl ]]; then
                        rm -rf -- "/root/cert/${domain}"
                    fi
                    LOGI "Certificate revoked and removed for domain: ${domain}" "已吊销并删除 ${domain} 的证书"

                    # If the panel currently serves this domain's cert, clear the stored paths
                    # so it stops loading the now-deleted files, then restart.
                    local existing_cert=$(panel_raw setting -getCert | grep 'cert:' | awk -F': ' '{print $2}' | tr -d '[:space:]')
                    if [[ "${existing_cert}" == "/root/cert/${domain}/"* ]]; then
                        panel_cli cert -reset
                        LOGI "Cleared panel certificate paths referencing ${domain}; restarting panel." \
                            "已清除面板中指向 ${domain} 的证书路径，正在重启面板"
                        restart
                    fi
                else
                    msg "Invalid domain entered." "域名不在列表中"
                fi
            fi
            ssl_cert_issue_main
            ;;
        3)
            local domains=$(find /root/cert/ -mindepth 1 -maxdepth 1 -type d -exec basename {} \; 2> /dev/null)
            if [ -z "$domains" ]; then
                msg "No certificates found to renew." "没有可续期的证书"
            else
                msg "Existing domains:" "已有域名："
                echo "$domains"
                read -rp "$(L "Please enter a domain from the list to renew the SSL certificate: " \
                    "请输入要续期证书的域名：")" domain
                if [[ -n "$domain" ]] && printf '%s\n' "$domains" | grep -Fxq -- "$domain"; then
                    if [[ "$domain" == ip && -f /root/cert/ip/.xui-ip-ssl/current/config ]]; then
                        if ip_ssl_scheduled /root/cert/ip renew-force; then
                            LOGI "IP certificate renewed." "IP 证书已续期"
                        else
                            LOGE "IP certificate renewal failed." "IP 证书续期失败"
                        fi
                    else
                        ~/.acme.sh/acme.sh --renew -d "${domain}" --force
                        LOGI "Certificate forcefully renewed for domain: $domain" "已强制续期 $domain 的证书"
                    fi
                else
                    msg "Invalid domain entered." "域名不在列表中"
                fi
            fi
            ssl_cert_issue_main
            ;;
        4)
            local domains=$(find /root/cert/ -mindepth 1 -maxdepth 1 -type d -exec basename {} \; 2> /dev/null)
            if [ -z "$domains" ]; then
                msg "No certificates found under /root/cert." "/root/cert 中没有证书"
            else
                msg "Existing domains and their paths:" "已有域名及其路径："
                for domain in $domains; do
                    local cert_path="/root/cert/${domain}/fullchain.pem"
                    local key_path="/root/cert/${domain}/privkey.pem"
                    if [[ -f "${cert_path}" && -f "${key_path}" ]]; then
                        msg "Domain: ${domain}" "域名：${domain}"
                        msg "\tCertificate Path: ${cert_path}" "\t证书路径：${cert_path}"
                        msg "\tPrivate Key Path: ${key_path}" "\t私钥路径：${key_path}"
                    else
                        msg "Domain: ${domain} - Certificate or Key missing." "域名：${domain}（缺少证书或私钥）"
                    fi
                done
            fi
            # The panel's configured certificate may live outside /root/cert
            # (e.g. certbot under /etc/letsencrypt) — show it too (#5070).
            local panel_cert=$(panel_raw setting -getCert | grep 'cert:' | awk -F': ' '{print $2}' | tr -d '[:space:]')
            if [[ -n "${panel_cert}" && "${panel_cert}" != /root/cert/* ]]; then
                msg "Panel certificate (custom path): ${panel_cert}" "面板证书（自定义路径）：${panel_cert}"
                if [[ -f "${panel_cert}" ]] && command -v openssl > /dev/null 2>&1; then
                    local panel_sans=$(openssl x509 -in "${panel_cert}" -noout -ext subjectAltName 2> /dev/null \
                        | grep -Eo 'DNS:[^,[:space:]]+' | cut -d: -f2 | tr '\n' ' ')
                    [[ -n "${panel_sans}" ]] && msg "\tCovers: ${panel_sans}" "\t覆盖：${panel_sans}"
                fi
            fi
            ssl_cert_issue_main
            ;;
        5)
            msg "${green}\t1.${plain} Use a certificate from /root/cert" \
                "${green}\t1.${plain} 使用 /root/cert 中的证书"
            msg "${green}\t2.${plain} Enter custom certificate file paths (e.g. certbot, /etc/letsencrypt/...)" \
                "${green}\t2.${plain} 填写自己的证书路径（例如 certbot、/etc/letsencrypt/...）"
            read -rp "$(L "Choose an option: " "请输入选项：")" pathChoice
            if [[ "$pathChoice" == "2" ]]; then
                read -rp "$(L "Certificate file path (fullchain): " "证书文件路径（fullchain）：")" webCertFile
                read -rp "$(L "Private key file path: " "私钥文件路径：")" webKeyFile
                if [[ -f "${webCertFile}" && -f "${webKeyFile}" ]]; then
                    panel_cli cert -webCert "$webCertFile" -webCertKey "$webKeyFile"
                    msg "Panel certificate paths set:" "已设置面板的证书路径："
                    msg "  - Certificate File: $webCertFile" "  - 证书文件：$webCertFile"
                    msg "  - Private Key File: $webKeyFile" "  - 私钥文件：$webKeyFile"
                    restart
                else
                    msg "Certificate or private key file not found." "找不到证书文件或私钥文件"
                fi
                ssl_cert_issue_main
                return
            fi
            local domains=$(find /root/cert/ -mindepth 1 -maxdepth 1 -type d -exec basename {} \; 2> /dev/null)
            if [ -z "$domains" ]; then
                msg "No certificates found." "没有证书"
            else
                msg "Available domains:" "可用域名："
                echo "$domains"
                read -rp "$(L "Please choose a domain to set the panel paths: " "请选择用于面板的域名：")" domain

                if [[ -n "$domain" ]] && printf '%s\n' "$domains" | grep -Fxq -- "$domain"; then
                    local webCertFile="/root/cert/${domain}/fullchain.pem"
                    local webKeyFile="/root/cert/${domain}/privkey.pem"

                    if [[ -f "${webCertFile}" && -f "${webKeyFile}" ]]; then
                        panel_cli cert -webCert "$webCertFile" -webCertKey "$webKeyFile"
                        msg "Panel paths set for domain: $domain" "已将 $domain 的证书用于面板"
                        msg "  - Certificate File: $webCertFile" "  - 证书文件：$webCertFile"
                        msg "  - Private Key File: $webKeyFile" "  - 私钥文件：$webKeyFile"
                        # Register the acme.sh install-cert hook so auto-renewal copies the
                        # renewed cert to these paths and reloads the panel. Without it acme.sh
                        # renews but never updates /root/cert, silently serving a stale cert.
                        if command -v ~/.acme.sh/acme.sh &> /dev/null && ~/.acme.sh/acme.sh --list 2> /dev/null | awk '{print $1}' | grep -Fxq "${domain}"; then
                            ~/.acme.sh/acme.sh --installcert --force -d "${domain}" \
                                --key-file "${webKeyFile}" \
                                --fullchain-file "${webCertFile}" \
                                --reloadcmd "x-ui restart" 2>&1 || true
                            msg "Registered acme.sh auto-renewal hook for ${domain}." \
                                "已登记 ${domain} 的 acme.sh 自动续期命令"
                        fi
                        restart
                    else
                        msg "Certificate or private key not found for domain: $domain." "找不到 $domain 的证书或私钥"
                    fi
                else
                    msg "Invalid domain entered." "域名不在列表中"
                fi
            fi
            ssl_cert_issue_main
            ;;
        6)
            msg "${yellow}Let's Encrypt SSL Certificate for IP Address${plain}" \
                "${yellow}为 IP 地址申请 Let's Encrypt 证书${plain}"
            msg "This will obtain a certificate for your server's IP using the shortlived profile." \
                "将使用 shortlived 配置为服务器 IP 申请证书"
            msg "${yellow}Certificate valid for ~6 days, auto-renews via acme.sh cron job.${plain}" \
                "${yellow}证书有效期约 6 天，由 acme.sh 定时任务自动续期${plain}"
            msg "${yellow}Port 80 must be open and accessible from the internet.${plain}" \
                "${yellow}80 端口必须开放，并能从公网访问${plain}"
            confirm "$(L "Do you want to proceed?" "是否继续？")" "y"
            if [[ $? == 0 ]]; then
                ssl_cert_issue_for_ip
            fi
            ssl_cert_issue_main
            ;;

        *)
            msg "${red}Invalid option. Please select a valid number.${plain}\n" \
                "${red}选项无效，请输入正确的数字${plain}\n"
            ssl_cert_issue_main
            ;;
    esac
}

ssl_cert_issue_for_ip() {
    local certPath="${1:-/root/cert/ip}"
    LOGI "Starting automatic SSL certificate generation for server IP..." "正在为服务器 IP 自动申请 SSL 证书…"
    LOGI "Using Let's Encrypt shortlived profile (~6 days validity, auto-renews)" \
        "使用 Let's Encrypt 的 shortlived 配置（有效期约 6 天，自动续期）"

    local existing_webBasePath=$(panel_raw setting -show | grep -Eo 'webBasePath: .+' | awk '{print $2}')
    local existing_port=$(panel_raw setting -show | grep -Eo 'port: .+' | awk '{print $2}')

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
        if [[ "${http_code}" == "200" ]] && ip_ssl_ipv4 "$ip_result"; then
            server_ip="${ip_result}"
            break
        fi
    done

    if [[ -n "$server_ip" ]]; then
        LOGI "Server IP detected: ${server_ip}" "检测到服务器 IP：${server_ip}"
        if ! confirm "$(L "Is ${server_ip} the correct incoming public IPv4 address for this server?" \
            "${server_ip} 是这台服务器的公网 IPv4 地址吗？")" "y"; then
            server_ip=""
        fi
    else
        LOGI "Could not auto-detect server IP from any provider." "无法自动获取服务器 IP"
    fi

    if [[ -z "$server_ip" ]]; then
        prompt_server_ipv4 || return 1
    fi

    LOGI "Issuing certificate for server IP: ${server_ip}" "正在为服务器 IP ${server_ip} 申请证书"

    local ipv6_addr
    ipv6_addr=$(ip_ssl_select_ipv6 1) || return 1

    # check for acme.sh first
    if ! command -v ~/.acme.sh/acme.sh &> /dev/null; then
        LOGI "acme.sh not found, installing..." "未安装 acme.sh，正在安装…"
        install_acme
        if [ $? -ne 0 ]; then
            LOGE "Failed to install acme.sh" "acme.sh 安装失败"
            return 1
        fi
    fi

    # install socat
    case "${release}" in
        ubuntu | debian | armbian)
            apt-get update > /dev/null 2>&1 && apt-get install socat -y > /dev/null 2>&1
            ;;
        fedora | amzn | virtuozzo | rhel | almalinux | rocky | ol)
            dnf makecache -y > /dev/null 2>&1 && dnf -y install socat > /dev/null 2>&1
            ;;
        centos)
            if [[ "${VERSION_ID}" =~ ^7 ]]; then
                yum makecache -y > /dev/null 2>&1 && yum -y install socat > /dev/null 2>&1
            else
                dnf makecache -y > /dev/null 2>&1 && dnf -y install socat > /dev/null 2>&1
            fi
            ;;
        arch | manjaro | parch)
            pacman -Sy --noconfirm socat > /dev/null 2>&1
            ;;
        opensuse-tumbleweed | opensuse-leap)
            zypper refresh > /dev/null 2>&1 && zypper -q install -y socat > /dev/null 2>&1
            ;;
        alpine)
            apk add socat curl openssl flock dcron > /dev/null 2>&1
            ;;
        *)
            LOGW "Unsupported OS for automatic socat installation" "当前系统不支持自动安装 socat"
            ;;
    esac

    # Choose port for HTTP-01 listener (default 80, allow override)
    local WebPort=""
    read -rp "$(L "Port to use for ACME HTTP-01 listener (default 80): " \
        "ACME HTTP-01 验证使用的端口（默认 80）：")" WebPort
    WebPort="${WebPort:-80}"
    if ! [[ "${WebPort}" =~ ^[0-9]+$ ]] || ((WebPort < 1 || WebPort > 65535)); then
        LOGE "Invalid port provided. Falling back to 80." "端口无效，改用 80"
        WebPort=80
    fi

    while true; do
        if is_port_in_use "${WebPort}"; then
            LOGI "Port ${WebPort} is currently in use." "端口 ${WebPort} 已被占用"

            local alt_port=""
            read -rp "$(L "Enter another port for acme.sh standalone listener (leave empty to abort): " \
                "请输入 acme.sh 使用的其他端口（留空则取消）：")" alt_port
            alt_port="${alt_port// /}"
            if [[ -z "${alt_port}" ]]; then
                LOGE "Port ${WebPort} is busy; cannot proceed with issuance." "端口 ${WebPort} 被占用，无法申请证书"
                return 1
            fi
            if ! [[ "${alt_port}" =~ ^[0-9]+$ ]] || ((alt_port < 1 || alt_port > 65535)); then
                LOGE "Invalid port provided." "端口无效"
                return 1
            fi
            WebPort="${alt_port}"
            continue
        else
            LOGI "Port ${WebPort} is free and ready for standalone validation." "端口 ${WebPort} 空闲，可用于验证"
            break
        fi
    done

    LOGI "Using port ${WebPort} to issue certificate for IP: ${server_ip}" \
        "正在使用端口 ${WebPort} 为 ${server_ip} 申请证书"
    if [[ "${WebPort}" -ne 80 ]]; then
        LOGI "Reminder: Let's Encrypt still reaches port 80; forward external port 80 to ${WebPort} for validation." \
            "注意：Let's Encrypt 仍会访问 80 端口，请将外部 80 端口转发到 ${WebPort}"
    fi

    # Reload command - restarts panel after renewal
    local reloadCmd="systemctl restart x-ui 2>/dev/null || rc-service x-ui restart 2>/dev/null"

    ip_ssl_enable_openrc_cron "$release" || return 1
    if ! ip_ssl_issue_and_install "$HOME/.acme.sh/acme.sh" "$server_ip" "$ipv6_addr" "$WebPort" "$certPath" "$reloadCmd"; then
        return 1
    fi
    LOGI "Certificate files installed and verified successfully" "证书文件已安装并通过验证"
    ~/.acme.sh/acme.sh --upgrade --auto-upgrade > /dev/null 2>&1

    # Prompt user to set panel paths after successful certificate installation
    local webCertFile="${certPath}/fullchain.pem"
    local webKeyFile="${certPath}/privkey.pem"

    read -rp "$(L "Would you like to set this certificate for the panel? (y/n): " \
        "是否将该证书用于面板？(y/n)：")" setPanel
    if [[ "$setPanel" == "y" || "$setPanel" == "Y" ]]; then
        if [[ -f "$webCertFile" && -f "$webKeyFile" ]]; then
            panel_cli cert -webCert "$webCertFile" -webCertKey "$webKeyFile"
            LOGI "Panel paths set for IP: $server_ip" "已将 $server_ip 的证书用于面板"
            LOGI "  - Certificate File: $webCertFile" "  - 证书文件：$webCertFile"
            LOGI "  - Private Key File: $webKeyFile" "  - 私钥文件：$webKeyFile"
            LOGI "  - Validity: ~6 days (auto-renews via the Normx IP certificate job)" \
                "  - 有效期：约 6 天（由 Normx 的 IP 证书任务自动续期）"
            msg "${green}Access URL: https://${server_ip}:${existing_port}${existing_webBasePath}${plain}" \
                "${green}访问地址：https://${server_ip}:${existing_port}${existing_webBasePath}${plain}"
            if [[ -n "$ipv6_addr" ]]; then
                msg "${green}IPv6 access URL: https://[${ipv6_addr}]:${existing_port}${existing_webBasePath}${plain}" \
                    "${green}IPv6 访问地址：https://[${ipv6_addr}]:${existing_port}${existing_webBasePath}${plain}"
            fi
            LOGI "Panel will restart to apply SSL certificate..." "面板将重启以启用证书…"
            restart
        else
            LOGE "Error: Certificate or private key file not found for IP: $server_ip." \
                "找不到 $server_ip 的证书文件或私钥文件"
            return 1
        fi
    else
        LOGI "Skipping panel path setting." "已跳过面板证书路径的设置"
    fi

    return 0
}

ssl_cert_issue() {
    local existing_webBasePath=$(panel_raw setting -show | grep -Eo 'webBasePath: .+' | awk '{print $2}')
    local existing_port=$(panel_raw setting -show | grep -Eo 'port: .+' | awk '{print $2}')
    # check for acme.sh first
    if ! command -v ~/.acme.sh/acme.sh &> /dev/null; then
        msg "acme.sh could not be found. we will install it" "未安装 acme.sh，正在安装"
        install_acme
        if [ $? -ne 0 ]; then
            LOGE "install acme failed, please check logs" "acme.sh 安装失败，请查看日志"
            exit 1
        fi
    fi

    # install socat
    case "${release}" in
        ubuntu | debian | armbian)
            apt-get update > /dev/null 2>&1 && apt-get install socat -y > /dev/null 2>&1
            ;;
        fedora | amzn | virtuozzo | rhel | almalinux | rocky | ol)
            dnf makecache -y > /dev/null 2>&1 && dnf -y install socat > /dev/null 2>&1
            ;;
        centos)
            if [[ "${VERSION_ID}" =~ ^7 ]]; then
                yum makecache -y > /dev/null 2>&1 && yum -y install socat > /dev/null 2>&1
            else
                dnf makecache -y > /dev/null 2>&1 && dnf -y install socat > /dev/null 2>&1
            fi
            ;;
        arch | manjaro | parch)
            pacman -Sy --noconfirm socat > /dev/null 2>&1
            ;;
        opensuse-tumbleweed | opensuse-leap)
            zypper refresh > /dev/null 2>&1 && zypper -q install -y socat > /dev/null 2>&1
            ;;
        alpine)
            apk add socat curl openssl > /dev/null 2>&1
            ;;
        *)
            LOGW "Unsupported OS for automatic socat installation" "当前系统不支持自动安装 socat"
            ;;
    esac
    if [ $? -ne 0 ]; then
        LOGE "install socat failed, please check logs" "socat 安装失败，请查看日志"
        exit 1
    else
        LOGI "install socat succeed..." "socat 安装完成"
    fi

    # get the domain here, and we need to verify it
    local domain=""
    while true; do
        read -rp "$(L "Please enter your domain name: " "请输入域名：")" domain
        domain="${domain// /}" # Trim whitespace

        if [[ -z "$domain" ]]; then
            LOGE "Domain name cannot be empty. Please try again." "域名不能为空，请重新输入"
            continue
        fi

        if ! is_domain "$domain"; then
            LOGE "Invalid domain format: ${domain}. Please enter a valid domain name." \
                "域名格式不正确：${domain}，请重新输入"
            continue
        fi

        break
    done
    LOGD "Your domain is: ${domain}, checking it..." "域名：${domain}，正在检查…"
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
            LOGI "Existing certificate found for ${domain}, will reuse it." "已有 ${domain} 的证书，将直接使用"
            [[ -n "${certInfo}" ]] && LOGI "${certInfo}"
        else
            LOGW "Found incomplete acme.sh state for ${domain} (no valid certificate files); cleaning it up and re-issuing." \
                "${domain} 的 acme.sh 记录不完整（没有有效的证书文件），将清理后重新申请"
            rm -rf ~/.acme.sh/${domain} ~/.acme.sh/${domain}_ecc
        fi
    fi
    if [[ ${cert_exists} -eq 0 ]]; then
        LOGI "Your domain is ready for issuing certificates now..." "域名检查完成，准备申请证书…"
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
    read -rp "$(L "Please choose which port to use (default is 80): " "请选择使用的端口（默认 80）：")" WebPort
    if [[ -z ${WebPort} ]]; then
        WebPort=80
    elif [[ ! ${WebPort} =~ ^[1-9][0-9]*$ || ${WebPort} -gt 65535 ]]; then
        LOGE "Your input ${WebPort} is invalid, will use default port 80." "端口 ${WebPort} 无效，改用默认端口 80"
        WebPort=80
    fi
    LOGI "Will use port: ${WebPort} to issue certificates. Please make sure this port is open." \
        "将使用端口 ${WebPort} 申请证书，请确认该端口已开放"

    if [[ ${cert_exists} -eq 0 ]]; then
        # issue the certificate
        ~/.acme.sh/acme.sh --set-default-ca --server letsencrypt --force
        ~/.acme.sh/acme.sh --issue -d ${domain} $(acme_listen_flag) --standalone --httpport ${WebPort} --force
        if [ $? -ne 0 ]; then
            LOGE "Issuing certificate failed, please check logs." "证书申请失败，请查看日志"
            rm -rf ~/.acme.sh/${domain} ~/.acme.sh/${domain}_ecc
            exit 1
        else
            LOGI "Issuing certificate succeeded, installing certificates..." "证书申请成功，正在安装…"
        fi
    else
        LOGI "Using existing certificate, installing certificates..." "使用已有证书，正在安装…"
    fi

    reloadCmd="x-ui restart"

    LOGI "Default --reloadcmd for ACME is: ${yellow}x-ui restart" "ACME 默认的 --reloadcmd：${yellow}x-ui restart"
    LOGI "This command will run on every certificate issue and renew." "每次签发和续期证书后都会执行该命令"
    read -rp "$(L "Would you like to modify --reloadcmd for ACME? (y/n): " \
        "是否修改 ACME 的 --reloadcmd？(y/n)：")" setReloadcmd
    if [[ "$setReloadcmd" == "y" || "$setReloadcmd" == "Y" ]]; then
        msg "\n${green}\t1.${plain} Preset: systemctl reload nginx ; x-ui restart" \
            "\n${green}\t1.${plain} 预设：systemctl reload nginx ; x-ui restart"
        msg "${green}\t2.${plain} Input your own command" "${green}\t2.${plain} 自行输入命令"
        msg "${green}\t0.${plain} Keep default reloadcmd" "${green}\t0.${plain} 保持默认命令"
        read -rp "$(L "Choose an option: " "请输入选项：")" choice
        case "$choice" in
            1)
                LOGI "Reloadcmd is: systemctl reload nginx ; x-ui restart" \
                    "已设置 reloadcmd：systemctl reload nginx ; x-ui restart"
                reloadCmd="systemctl reload nginx ; x-ui restart"
                ;;
            2)
                LOGD "It's recommended to put x-ui restart at the end, so it won't raise an error if other services fails" \
                    "建议将 x-ui restart 放在最后，避免其他服务失败时报错"
                read -rp "$(L "Please enter your reloadcmd (example: systemctl reload nginx ; x-ui restart): " \
                    "请输入 reloadcmd（例如 systemctl reload nginx ; x-ui restart）：")" reloadCmd
                LOGI "Your reloadcmd is: ${reloadCmd}" "已设置 reloadcmd：${reloadCmd}"
                ;;
            *)
                LOGI "Keep default reloadcmd" "保持默认的 reloadcmd"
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
        LOGI "Installing certificate succeeded, enabling auto renew..." "证书安装完成，正在启用自动续期…"
    else
        LOGE "Installing certificate failed, exiting." "证书安装失败，已退出"
        if [[ ${cert_exists} -eq 0 ]]; then
            rm -rf ~/.acme.sh/${domain} ~/.acme.sh/${domain}_ecc
        fi
        exit 1
    fi

    # enable auto-renew
    ~/.acme.sh/acme.sh --upgrade --auto-upgrade
    if [ $? -ne 0 ]; then
        LOGE "Auto renew failed, certificate details:" "自动续期启用失败，证书信息："
        ls -lah cert/*
        chmod 600 $certPath/privkey.pem
        chmod 644 $certPath/fullchain.pem
        exit 1
    else
        LOGI "Auto renew succeeded, certificate details:" "自动续期已启用，证书信息："
        ls -lah cert/*
        chmod 600 $certPath/privkey.pem
        chmod 644 $certPath/fullchain.pem
    fi

    # Prompt user to set panel paths after successful certificate installation
    read -rp "$(L "Would you like to set this certificate for the panel? (y/n): " \
        "是否将该证书用于面板？(y/n)：")" setPanel
    if [[ "$setPanel" == "y" || "$setPanel" == "Y" ]]; then
        local webCertFile="/root/cert/${domain}/fullchain.pem"
        local webKeyFile="/root/cert/${domain}/privkey.pem"

        if [[ -f "$webCertFile" && -f "$webKeyFile" ]]; then
            panel_cli cert -webCert "$webCertFile" -webCertKey "$webKeyFile"
            LOGI "Panel paths set for domain: $domain" "已将 $domain 的证书用于面板"
            LOGI "  - Certificate File: $webCertFile" "  - 证书文件：$webCertFile"
            LOGI "  - Private Key File: $webKeyFile" "  - 私钥文件：$webKeyFile"
            msg "${green}Access URL: https://${domain}:${existing_port}${existing_webBasePath}${plain}" \
                "${green}访问地址：https://${domain}:${existing_port}${existing_webBasePath}${plain}"
            restart
        else
            LOGE "Error: Certificate or private key file not found for domain: $domain." \
                "找不到 $domain 的证书文件或私钥文件"
        fi
    else
        LOGI "Skipping panel path setting." "已跳过面板证书路径的设置"
    fi
}

ssl_cert_issue_CF() {
    local existing_webBasePath=$(panel_raw setting -show | grep -Eo 'webBasePath: .+' | awk '{print $2}')
    local existing_port=$(panel_raw setting -show | grep -Eo 'port: .+' | awk '{print $2}')
    LOGI "****** Instructions for Use ******" "****** 使用说明 ******"
    LOGI "Follow the steps below to complete the process:" "请按以下步骤操作："
    LOGI "1. A Cloudflare API Token (recommended, scoped to Zone:DNS:Edit) or the Global API Key + registered email." \
        "1. 准备 Cloudflare API 令牌（推荐，权限为 Zone:DNS:Edit），或 Global API Key 和注册邮箱"
    LOGI "2. The Domain Name." "2. 准备域名"
    LOGI "3. Once the certificate is issued, you will be prompted to set the certificate for the panel (optional)." \
        "3. 证书签发后，可选择是否用于面板"
    LOGI "4. The script also supports automatic renewal of the SSL certificate after installation." \
        "4. 证书安装后支持自动续期"

    confirm "$(L "Do you confirm the information and wish to proceed? [y/n]" "确认以上信息并继续？[y/n]")" "y"

    if [ $? -eq 0 ]; then
        # Check for acme.sh first
        if ! command -v ~/.acme.sh/acme.sh &> /dev/null; then
            msg "acme.sh could not be found. We will install it." "未安装 acme.sh，正在安装"
            install_acme
            if [ $? -ne 0 ]; then
                LOGE "Install acme failed, please check logs." "acme.sh 安装失败，请查看日志"
                exit 1
            fi
        fi

        CF_Domain=""

        LOGD "Please set a domain name:" "请设置域名："
        read -rp "$(L "Input your domain here: " "请输入域名：")" CF_Domain
        LOGD "Your domain name is set to: ${CF_Domain}" "域名：${CF_Domain}"

        # Cloudflare API credentials: an API Token (recommended, scoped to a
        # single zone) or the account-wide Global API Key. acme.sh reads
        # CF_Token for tokens, or CF_Key + CF_Email for the Global Key.
        CF_KeyType=""
        read -rp "$(L "Are you using a Cloudflare API Token or Global API Key? (t/g) [Default t]: " \
            "使用 Cloudflare API 令牌还是 Global API Key？(t/g) [默认 t]：")" CF_KeyType
        CF_KeyType=${CF_KeyType:-t}

        if [[ "$CF_KeyType" == "g" || "$CF_KeyType" == "G" ]]; then
            CF_GlobalKey=""
            CF_AccountEmail=""
            LOGD "Please set the Global API Key:" "请设置 Global API Key："
            read -rp "$(L "Input your key here: " "请输入 Key：")" CF_GlobalKey
            LOGD "Please set up the registered email:" "请设置注册邮箱："
            read -rp "$(L "Input your email here: " "请输入邮箱：")" CF_AccountEmail
            export CF_Key="${CF_GlobalKey}"
            export CF_Email="${CF_AccountEmail}"
        else
            CF_ApiToken=""
            LOGD "Please set the API Token:" "请设置 API 令牌："
            read -rp "$(L "Input your token here: " "请输入令牌：")" CF_ApiToken
            export CF_Token="${CF_ApiToken}"
        fi

        # Set the default CA to Let's Encrypt
        ~/.acme.sh/acme.sh --set-default-ca --server letsencrypt --force
        if [ $? -ne 0 ]; then
            LOGE "Default CA, Let'sEncrypt fail, script exiting..." "无法将默认 CA 设为 Let's Encrypt，已退出"
            exit 1
        fi

        # Issue the certificate using Cloudflare DNS
        ~/.acme.sh/acme.sh --issue --dns dns_cf -d ${CF_Domain} -d *.${CF_Domain} --log --force
        if [ $? -ne 0 ]; then
            LOGE "Certificate issuance failed, script exiting..." "证书签发失败，已退出"
            exit 1
        else
            LOGI "Certificate issued successfully, Installing..." "证书签发成功，正在安装…"
        fi

        # Install the certificate
        certPath="/root/cert/${CF_Domain}"
        if [ -d "$certPath" ]; then
            rm -rf ${certPath}
        fi

        mkdir -p ${certPath}
        if [ $? -ne 0 ]; then
            LOGE "Failed to create directory: ${certPath}" "无法创建目录：${certPath}"
            exit 1
        fi

        reloadCmd="x-ui restart"

        LOGI "Default --reloadcmd for ACME is: ${yellow}x-ui restart" "ACME 默认的 --reloadcmd：${yellow}x-ui restart"
        LOGI "This command will run on every certificate issue and renew." "每次签发和续期证书后都会执行该命令"
        read -rp "$(L "Would you like to modify --reloadcmd for ACME? (y/n): " \
            "是否修改 ACME 的 --reloadcmd？(y/n)：")" setReloadcmd
        if [[ "$setReloadcmd" == "y" || "$setReloadcmd" == "Y" ]]; then
            msg "\n${green}\t1.${plain} Preset: systemctl reload nginx ; x-ui restart" \
                "\n${green}\t1.${plain} 预设：systemctl reload nginx ; x-ui restart"
            msg "${green}\t2.${plain} Input your own command" "${green}\t2.${plain} 自行输入命令"
            msg "${green}\t0.${plain} Keep default reloadcmd" "${green}\t0.${plain} 保持默认命令"
            read -rp "$(L "Choose an option: " "请输入选项：")" choice
            case "$choice" in
                1)
                    LOGI "Reloadcmd is: systemctl reload nginx ; x-ui restart" \
                        "已设置 reloadcmd：systemctl reload nginx ; x-ui restart"
                    reloadCmd="systemctl reload nginx ; x-ui restart"
                    ;;
                2)
                    LOGD "It's recommended to put x-ui restart at the end, so it won't raise an error if other services fails" \
                        "建议将 x-ui restart 放在最后，避免其他服务失败时报错"
                    read -rp "$(L "Please enter your reloadcmd (example: systemctl reload nginx ; x-ui restart): " \
                        "请输入 reloadcmd（例如 systemctl reload nginx ; x-ui restart）：")" reloadCmd
                    LOGI "Your reloadcmd is: ${reloadCmd}" "已设置 reloadcmd：${reloadCmd}"
                    ;;
                *)
                    LOGI "Keep default reloadcmd" "保持默认的 reloadcmd"
                    ;;
            esac
        fi
        ~/.acme.sh/acme.sh --installcert --force -d ${CF_Domain} -d *.${CF_Domain} \
            --key-file ${certPath}/privkey.pem \
            --fullchain-file ${certPath}/fullchain.pem --reloadcmd "${reloadCmd}"

        if [ $? -ne 0 ]; then
            LOGE "Certificate installation failed, script exiting..." "证书安装失败，已退出"
            exit 1
        else
            LOGI "Certificate installed successfully, Turning on automatic updates..." "证书已安装，正在启用自动更新…"
        fi

        # Enable auto-update
        ~/.acme.sh/acme.sh --upgrade --auto-upgrade
        if [ $? -ne 0 ]; then
            LOGE "Auto update setup failed, script exiting..." "自动更新设置失败，已退出"
            exit 1
        else
            LOGI "The certificate is installed and auto-renewal is turned on. Specific information is as follows:" \
                "证书已安装，自动续期已启用，详细信息："
            ls -lah ${certPath}/*
            chmod 600 ${certPath}/privkey.pem
            chmod 644 ${certPath}/fullchain.pem
        fi

        # Prompt user to set panel paths after successful certificate installation
        read -rp "$(L "Would you like to set this certificate for the panel? (y/n): " \
            "是否将该证书用于面板？(y/n)：")" setPanel
        if [[ "$setPanel" == "y" || "$setPanel" == "Y" ]]; then
            local webCertFile="${certPath}/fullchain.pem"
            local webKeyFile="${certPath}/privkey.pem"

            if [[ -f "$webCertFile" && -f "$webKeyFile" ]]; then
                panel_cli cert -webCert "$webCertFile" -webCertKey "$webKeyFile"
                LOGI "Panel paths set for domain: $CF_Domain" "已将 $CF_Domain 的证书用于面板"
                LOGI "  - Certificate File: $webCertFile" "  - 证书文件：$webCertFile"
                LOGI "  - Private Key File: $webKeyFile" "  - 私钥文件：$webKeyFile"
                msg "${green}Access URL: https://${CF_Domain}:${existing_port}${existing_webBasePath}${plain}" \
                    "${green}访问地址：https://${CF_Domain}:${existing_port}${existing_webBasePath}${plain}"
                restart
            else
                LOGE "Error: Certificate or private key file not found for domain: $CF_Domain." \
                    "找不到 $CF_Domain 的证书文件或私钥文件"
            fi
        else
            LOGI "Skipping panel path setting." "已跳过面板证书路径的设置"
        fi
    else
        show_menu
    fi
}

run_speedtest() {
    # Check if Speedtest is already installed
    if ! command -v speedtest &> /dev/null; then
        # If not installed, determine installation method
        if command -v snap &> /dev/null; then
            # Use snap to install Speedtest
            msg "Installing Speedtest using snap..." "正在通过 snap 安装 Speedtest…"
            snap install speedtest
        else
            # Fallback to using package managers
            local pkg_manager=""
            local speedtest_install_script=""

            if command -v dnf &> /dev/null; then
                pkg_manager="dnf"
                speedtest_install_script="https://packagecloud.io/install/repositories/ookla/speedtest-cli/script.rpm.sh"
            elif command -v yum &> /dev/null; then
                pkg_manager="yum"
                speedtest_install_script="https://packagecloud.io/install/repositories/ookla/speedtest-cli/script.rpm.sh"
            elif command -v apt-get &> /dev/null; then
                pkg_manager="apt-get"
                speedtest_install_script="https://packagecloud.io/install/repositories/ookla/speedtest-cli/script.deb.sh"
            elif command -v apt &> /dev/null; then
                pkg_manager="apt"
                speedtest_install_script="https://packagecloud.io/install/repositories/ookla/speedtest-cli/script.deb.sh"
            fi

            if [[ -z $pkg_manager ]]; then
                msg "Error: Package manager not found. You may need to install Speedtest manually." \
                    "找不到包管理器，请手动安装 Speedtest"
                return 1
            else
                msg "Installing Speedtest using $pkg_manager..." "正在通过 $pkg_manager 安装 Speedtest…"
                curl -s $speedtest_install_script | bash
                $pkg_manager install -y speedtest
            fi
        fi
    fi

    speedtest
}

run_librespeed() {
    local nc=$'\033[0m'
    local ls_user="librespeed" # username
    local ls_bin="/usr/local/bin/librespeed-cli" # path to binary file
    local action launch=0

    if [ "$(id -u)" -ne 0 ]; then # block launch as root
        msg "${red}Run as root (needed for install and user management).${nc}" \
            "${red}请使用 root 权限运行，安装和管理用户时需要${nc}"
        return 1
    fi

    msg "${yellow}What do you want to do?\n1) Use\n2) Install/Update\n3) Delete${nc}" \
        "${yellow}请选择操作：\n1) 使用\n2) 安装/更新\n3) 删除${nc}" # Menu section
    read -rp "$(L "Choose an option: " "请输入选项：")" action

    case "$action" in #Launch
        1)
            if [ -x "$ls_bin" ]; then
                launch=1
            else
                msg "${red}LibreSpeed is not installed!${nc}" "${red}未安装 LibreSpeed${nc}"
                return 1
            fi
            ;;

        2)
            msg "${yellow}Installing/Updating LibreSpeed...${nc}" "${yellow}正在安装/更新 LibreSpeed…${nc}"
            (
                set -euo pipefail

                for dep in curl jq tar sha256sum install awk; do
                    command -v "$dep" &>/dev/null || { msg "${red}Missing dependency: $dep${nc}" \
                        "${red}缺少依赖：$dep${nc}"; exit 1; }
                done

                # Architecture detection
                local arch
                case "$(uname -m)" in
                    x86_64|amd64)   arch=amd64 ;;
                    aarch64|arm64)  arch=arm64 ;;
                    armv7l|armv8l)  arch=armv7 ;;
                    armv6l)         arch=armv6 ;;
                    i386|i686)      arch=386 ;;
                    *) msg "${red}Unsupported architecture: $(uname -m)${nc}" \
                        "${red}不支持的架构：$(uname -m)${nc}"; exit 1 ;;
                esac

                local tmp release_json version asset url sums_url expected actual
                local curl_opts=(--proto '=https' --tlsv1.2 -fsSL)
                tmp=$(mktemp -d) || exit 1
                trap 'rm -rf "$tmp"' EXIT

                release_json=$(curl "${curl_opts[@]}" "https://api.github.com/repos/librespeed/speedtest-cli/releases/latest") || exit 1 # official github api
                version=$(jq -r '.tag_name | ltrimstr("v")' <<<"$release_json") || exit 1
                if [[ -z "$version" || "$version" == "null" ]]; then
                    msg "${red}Invalid LibreSpeed release metadata${nc}" "${red}LibreSpeed 的版本信息无效${nc}"
                    exit 1
                fi
                asset="librespeed-cli_${version}_linux_${arch}.tar.gz"

                url=$(jq -r --arg n "$asset" '.assets[] | select(.name==$n) | .browser_download_url' <<<"$release_json") || exit 1
                [ -n "$url" ] || { msg "${red}No release asset named $asset${nc}" \
                    "${red}没有名为 $asset 的发布文件${nc}"; exit 1; }

                msg "${yellow}Downloading $asset...${nc}" "${yellow}正在下载 ${asset}…${nc}"
                curl "${curl_opts[@]}" -o "$tmp/$asset" "$url" || exit 1

                # checking hashsum, but it'll stil empty for else function 
                sums_url=$(jq -r '[.assets[] | select(.name | test("checksum|sha256";"i"))][0].browser_download_url // empty' <<<"$release_json") || exit 1
                if [ -n "$sums_url" ]; then
                    curl "${curl_opts[@]}" -o "$tmp/checksums" "$sums_url" || exit 1
                    expected=$(awk -v f="$asset" '$2==f || $2=="*" f {print $1}' "$tmp/checksums") || exit 1
                else
                    expected=$(jq -r --arg n "$asset" '.assets[] | select(.name==$n) | .digest // empty' <<<"$release_json") || exit 1
                    expected=${expected#sha256:}
                fi
                [ -n "$expected" ] || { msg "${red}No checksum available, aborting.${nc}" \
                    "${red}没有校验值，已中止${nc}"; exit 1; }

                actual=$(sha256sum "$tmp/$asset" | awk '{print $1}') || exit 1
                if [ "$actual" != "$expected" ]; then
                    msg "${red}Checksum mismatch!\n expected: $expected\n actual:   $actual${nc}" \
                        "${red}校验值不一致\n 应为：$expected\n 实际：$actual${nc}" #something is wrong with hashsum
                    exit 1
                fi
                msg "${green}Checksum OK.${nc}" "${green}校验通过${nc}" # all good with hashsum

                # Extract only the binary; install root-owned so the service user can't modify it
                tar -xzf "$tmp/$asset" -C "$tmp" librespeed-cli || exit 1
                command install -o root -g root -m 0755 "$tmp/librespeed-cli" "$ls_bin" || exit 1 # very low privilage permissions
                rm -f /usr/bin/librespeed-cli || exit 1
            ) || { msg "${red}Install failed.${nc}" "${red}安装失败${nc}"; return 1; } 
            launch=1
            ;;

        3)
            rm -f "$ls_bin" /usr/bin/librespeed-cli # Deleting librespeed-cli
            id -u "$ls_user" &>/dev/null && userdel "$ls_user"
            msg "${green}LibreSpeed was deleted!${nc}" "${green}LibreSpeed 已删除${nc}" 
            ;;

        *)
            msg "${red}Invalid option.${nc}" "${red}选项无效${nc}"
            return 1
            ;;
    esac

    if [ "$launch" -eq 1 ]; then
        # Create the locked-down system account
        if ! id -u "$ls_user" &>/dev/null; then
            useradd --system --no-create-home --home-dir /nonexistent \
                    --shell "$(command -v nologin || echo /usr/sbin/nologin)" "$ls_user" \
                || { msg "${red}Could not create user $ls_user${nc}" "${red}无法创建用户 $ls_user${nc}"; return 1; }
        fi
        msg "${green}Starting LibreSpeed...${nc}" "${green}正在启动 LibreSpeed…${nc}"
        runuser -u "$ls_user" -- env -i HOME=/nonexistent PATH=/usr/bin:/bin "$ls_bin"
    fi
}

ip_validation() {
    ipv6_regex="^(([0-9a-fA-F]{1,4}:){7,7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:)|fe80:(:[0-9a-fA-F]{0,4}){0,4}%[0-9a-zA-Z]{1,}|::(ffff(:0{1,4}){0,1}:){0,1}((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])|([0-9a-fA-F]{1,4}:){1,4}:((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9]))$"
    ipv4_regex="^((25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]?|0)\.){3}(25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]?|0)$"
}

iplimit_main() {
    msg "\n${green}\t 1.${plain} Install Fail2ban and configure IP Limit" \
        "\n${green}\t 1.${plain} 安装 Fail2ban 并配置 IP 限制"
    msg "${green}\t 2.${plain} Change Ban Duration" "${green}\t 2.${plain} 修改封禁时长"
    msg "${green}\t 3.${plain} Unban Everyone" "${green}\t 3.${plain} 解除全部封禁"
    msg "${green}\t 4.${plain} Ban Logs" "${green}\t 4.${plain} 封禁日志"
    msg "${green}\t 5.${plain} Ban an IP Address" "${green}\t 5.${plain} 封禁 IP"
    msg "${green}\t 6.${plain} Unban an IP Address" "${green}\t 6.${plain} 解封 IP"
    msg "${green}\t 7.${plain} Real-Time Logs" "${green}\t 7.${plain} 实时日志"
    msg "${green}\t 8.${plain} Service Status" "${green}\t 8.${plain} 服务状态"
    msg "${green}\t 9.${plain} Service Restart" "${green}\t 9.${plain} 重启服务"
    msg "${green}\t10.${plain} Uninstall Fail2ban and IP Limit" "${green}\t10.${plain} 卸载 Fail2ban 和 IP 限制"
    msg "${green}\t 0.${plain} Back to Main Menu" "${green}\t 0.${plain} 返回主菜单"
    read -rp "$(L "Choose an option: " "请输入选项：")" choice
    case "$choice" in
        0)
            show_menu
            ;;
        1)
            msg "IP Limit bans apply host-wide and can interrupt other clients behind a shared relay." \
                "IP 限制的封禁对整台服务器生效，共用同一中转的其他用户也可能断线"
            confirm "$(L "Enable IP Limit and restart the running panel to apply the choice?" \
                "启用 IP 限制并重启面板，使设置生效？")" "n"
            if [[ $? == 0 ]]; then
                install_iplimit
            else
                iplimit_main
            fi
            ;;
        2)
            local preference
            if ! preference=$(read_fail2ban_preference) || [[ "$preference" == "false" ]] || ! iplimit_jail_configured; then
                LOGE "Enable IP Limit before changing its ban duration." "请先启用 IP 限制，再修改封禁时长"
                iplimit_main
                return
            fi
            read -rp "$(L "Please enter new Ban Duration in Minutes [default 30]: " \
                "请输入新的封禁时长（分钟）[默认 30]：")" NUM
            if [[ $NUM =~ ^[0-9]+$ ]]; then
                create_iplimit_jails "$NUM" && fail2ban-client reload 3x-ipl
            else
                msg "${red}${NUM} is not a number! Please, try again.${plain}" \
                    "${red}${NUM} 不是数字，请重新输入${plain}"
            fi
            iplimit_main
            ;;
        3)
            confirm "$(L "Proceed with Unbanning everyone from IP Limit jail?" "确定要解除全部封禁吗？")" "y"
            if [[ $? == 0 ]]; then
                fail2ban-client reload --restart --unban 3x-ipl
                truncate -s 0 "${iplimit_banned_log_path}"
                msg "${green}All users Unbanned successfully.${plain}" "${green}已解除全部封禁${plain}"
                iplimit_main
            else
                msg "${yellow}Cancelled.${plain}" "${yellow}已取消${plain}"
            fi
            iplimit_main
            ;;
        4)
            show_banlog
            iplimit_main
            ;;
        5)
            read -rp "$(L "Enter the IP address you want to ban: " "请输入要封禁的 IP：")" ban_ip
            ip_validation
            if [[ $ban_ip =~ $ipv4_regex || $ban_ip =~ $ipv6_regex ]]; then
                fail2ban-client set 3x-ipl banip "$ban_ip"
                msg "${green}IP Address ${ban_ip} has been banned successfully.${plain}" \
                    "${green}已封禁 ${ban_ip}${plain}"
            else
                msg "${red}Invalid IP address format! Please try again.${plain}" \
                    "${red}IP 格式不正确，请重新输入${plain}"
            fi
            iplimit_main
            ;;
        6)
            read -rp "$(L "Enter the IP address you want to unban: " "请输入要解封的 IP：")" unban_ip
            ip_validation
            if [[ $unban_ip =~ $ipv4_regex || $unban_ip =~ $ipv6_regex ]]; then
                fail2ban-client set 3x-ipl unbanip "$unban_ip"
                msg "${green}IP Address ${unban_ip} has been unbanned successfully.${plain}" \
                    "${green}已解封 ${unban_ip}${plain}"
            else
                msg "${red}Invalid IP address format! Please try again.${plain}" \
                    "${red}IP 格式不正确，请重新输入${plain}"
            fi
            iplimit_main
            ;;
        7)
            tail -f /var/log/fail2ban.log
            iplimit_main
            ;;
        8)
            service fail2ban status
            iplimit_main
            ;;
        9)
            if [[ $release == "alpine" ]]; then
                rc-service fail2ban restart
            else
                systemctl restart fail2ban
            fi
            iplimit_main
            ;;
        10)
            remove_iplimit
            iplimit_main
            ;;
        *)
            msg "${red}Invalid option. Please select a valid number.${plain}\n" \
                "${red}选项无效，请输入正确的数字${plain}\n"
            iplimit_main
            ;;
    esac
}

read_fail2ban_preference() {
    (
        local envfile
        envfile=$(xui_env_file_path)
        if [[ -e "$envfile" ]]; then
            # shellcheck disable=SC1090
            source "$envfile" || return 1
        fi
        if [[ ${XUI_ENABLE_FAIL2BAN+x} ]]; then
            if [[ "$XUI_ENABLE_FAIL2BAN" == "true" ]]; then
                printf 'true\n'
            else
                printf 'false\n'
            fi
        fi
    )
}

persist_fail2ban_preference() {
    local choice="$1" envfile temp
    envfile=$(xui_env_file_path)
    if [[ -L "$envfile" ]]; then
        envfile=$(readlink -f -- "$envfile") || return 1
    fi
    mkdir -p -- "${envfile%/*}" || return 1
    temp=$(mktemp "${envfile}.XXXXXX") || return 1
    if [[ -e "$envfile" ]] && ! {
        cp -p -- "$envfile" "$temp" &&
            awk '!/^[[:space:]]*(export[[:space:]]+)?XUI_ENABLE_FAIL2BAN=/' "$envfile" > "$temp"
    }; then
        rm -f -- "$temp"
        return 1
    fi
    if ! printf 'XUI_ENABLE_FAIL2BAN=%s\n' "$choice" >> "$temp" || ! mv -f -- "$temp" "$envfile"; then
        rm -f -- "$temp"
        return 1
    fi
}

iplimit_jail_configured() {
    [[ -f /etc/fail2ban/jail.d/3x-ipl.conf ]] ||
        grep -Eq '^[[:space:]]*\[3x-ipl\]' /etc/fail2ban/jail.conf /etc/fail2ban/jail.local 2>/dev/null ||
        fail2ban-client status 3x-ipl > /dev/null 2>&1
}

setup_fail2ban_for_lifecycle() {
    local mode="$1" choice
    choice=$(read_fail2ban_preference) || return 1
    if [[ -z "$choice" ]] && iplimit_jail_configured; then
        # Preserve legacy jails, including later overrides to their enabled state.
        ensure_iplimit_ban_tools
        return
    fi
    if [[ -z "$choice" ]]; then
        choice=false
        if [[ "$mode" == "install" && "${NONINTERACTIVE:-1}" == "0" ]]; then
            msg "IP Limit bans apply host-wide and can interrupt other clients behind a shared relay." \
                "IP 限制的封禁对整台服务器生效，共用同一中转的其他用户也可能断线"
            if confirm "$(L "Install Fail2ban and enable IP Limit?" "安装 Fail2ban 并启用 IP 限制？")" "n"; then
                choice=true
            fi
        fi
    fi
    persist_fail2ban_preference "$choice" || return 1
    if [[ "$choice" == "false" ]]; then
        msg "IP Limit enforcement is opted out." "IP 限制未启用"
        return 0
    fi
    if command -v fail2ban-client > /dev/null 2>&1 && iplimit_jail_configured; then
        ensure_iplimit_ban_tools || return 1
        fail2ban-client status 3x-ipl > /dev/null 2>&1 || start_iplimit_jail
        return
    fi
    XUI_ENABLE_FAIL2BAN=true setup_fail2ban_iplimit
}

setup_fail2ban_iplimit() {
    if ! command -v fail2ban-client &> /dev/null; then
        msg "${green}Fail2ban is not installed. Installing now...!${plain}\n" \
            "${green}未安装 Fail2ban，正在安装…${plain}\n"

        # Install fail2ban together with nftables. Recent fail2ban packages
        # default to `banaction = nftables-multiport` in /etc/fail2ban/jail.conf,
        # but the `nftables` package isn't pulled in as a dependency on most
        # minimal server images (Debian 12+, Ubuntu 24+, fresh RHEL-family).
        # Without `nft` in PATH the default sshd jail fails to ban with
        #   stderr: '/bin/sh: 1: nft: not found'
        # even though our own 3x-ipl jail uses iptables. Bundling the binary
        # at install time prevents that confusing log spam for new installs.
        case "${release}" in
            ubuntu)
                apt-get update
                if [[ "${os_version}" -ge 2400 ]]; then
                    apt-get install python3-pip -y
                    python3 -m pip install pyasynchat --break-system-packages
                fi
                if [[ "$os_version" -ge 2200 ]]; then
                    apt-get install -y python3-systemd
                fi
                apt-get install fail2ban nftables -y
                ;;
            debian)
                apt-get update
                if [ "$os_version" -ge 12 ]; then
                    apt-get install -y python3-systemd
                fi
                apt-get install -y fail2ban nftables
                ;;
            armbian)
                apt-get update && apt-get install fail2ban nftables -y
                ;;
            fedora | amzn | virtuozzo | rhel | almalinux | rocky | ol)
                if [[ "${release}" != "fedora" ]] && ! dnf repolist enabled 2> /dev/null | grep -qiw epel; then
                    dnf install -y epel-release \
                        || dnf install -y "https://dl.fedoraproject.org/pub/epel/epel-release-latest-$(rpm -E %rhel).noarch.rpm" \
                        || msg "${yellow}Could not enable the EPEL repository; fail2ban is only available from EPEL on this distro.${plain}" \
                            "${yellow}无法启用 EPEL 仓库，当前系统只能从 EPEL 安装 Fail2ban${plain}"
                fi
                dnf makecache -y && dnf -y install fail2ban nftables
                ;;
            centos)
                if [[ "${VERSION_ID}" =~ ^7 ]]; then
                    yum makecache -y && yum install epel-release -y
                    # On EL7 fail2ban pulls in firewalld, which is enabled on the
                    # next boot and blocks every panel/inbound port. The IP Limit
                    # jail uses raw iptables, so a firewalld that was not there
                    # before is not needed: keep it from starting on reboot.
                    rpm -q firewalld &> /dev/null && had_firewalld=1 || had_firewalld=0
                    yum -y install fail2ban nftables
                    if [[ "${had_firewalld}" == "0" ]] && rpm -q firewalld &> /dev/null; then
                        systemctl disable firewalld 2> /dev/null
                        msg "${yellow}firewalld was pulled in by fail2ban and has been disabled so it does not block your ports after a reboot.${plain}\n" \
                            "${yellow}firewalld 随 Fail2ban 一起安装，已将其停用，避免重启后封锁端口${plain}\n"
                    fi
                else
                    dnf makecache -y && dnf -y install fail2ban nftables
                fi
                ;;
            arch | manjaro | parch)
                pacman -Sy --noconfirm fail2ban nftables
                ;;
            alpine)
                apk add fail2ban nftables
                ;;
            *)
                msg "${red}Unsupported operating system. Please check the script and install the necessary packages manually.${plain}\n" \
                    "${red}不支持当前操作系统，请查看脚本并手动安装所需的软件包${plain}\n"
                return 1
                ;;
        esac

        if ! command -v fail2ban-client &> /dev/null; then
            msg "${red}Fail2ban installation failed.${plain}\n" "${red}Fail2ban 安装失败${plain}\n"
            return 1
        fi

        msg "${green}Fail2ban installed successfully!${plain}\n" "${green}Fail2ban 安装完成${plain}\n"
    else
        msg "${yellow}Fail2ban is already installed.${plain}\n" "${yellow}Fail2ban 已经安装${plain}\n"
    fi

    msg "${green}Configuring IP Limit...${plain}\n" "${green}正在配置 IP 限制…${plain}\n"

    # make sure there's no conflict for jail files
    iplimit_remove_conflicts || return 1

    # Check if log file exists
    if ! test -f "${iplimit_banned_log_path}"; then
        touch "$iplimit_banned_log_path" || return 1
    fi

    # Check if service log file exists so fail2ban won't return error
    if ! test -f "${iplimit_log_path}"; then
        touch "$iplimit_log_path" || return 1
    fi

    # Create the iplimit jail files
    # we didn't pass the bantime here to use the default value
    create_iplimit_jails || return 1

    start_iplimit_jail || return 1

    msg "${green}IP Limit installed and configured successfully!${plain}\n" \
        "${green}IP 限制已安装并配置完成${plain}\n"
    return 0
}

configure_default_sshd_backend() {
    local config_dir="$1" auth_log="$2" jail_file
    local override="$config_dir/jail.d/3x-ipl-backend.conf"
    [[ ( "$release" == "debian" && ${os_version:-0} -ge 12 ) || ( "$release" == "ubuntu" && ${os_version:-0} -ge 2200 ) ]] || return 0
    [[ ! -e "$auth_log" && ! -e "$override" && ! -L "$override" && ! -e "$config_dir/paths-overrides.local" ]] || return 0

    # Repair the distro's stock SSH jail for journal-only hosts.
    awk '
        /^[[:space:]]*\[/ { section = $0 }
        section ~ /\[DEFAULT\]/ && /^[[:space:]]*backend[[:space:]]*=[[:space:]]*auto[[:space:]]*$/ { stock_backend = 1 }
        section ~ /\[sshd\]/ && /^[[:space:]]*backend[[:space:]]*=[[:space:]]*%[(]sshd_backend[)]s[[:space:]]*$/ { stock_ssh = 1 }
        section ~ /\[sshd\]/ && /^[[:space:]]*logpath[[:space:]]*=[[:space:]]*%[(]sshd_log[)]s[[:space:]]*$/ { stock_log = 1 }
        END { exit !(stock_backend && stock_ssh && stock_log) }
    ' "$config_dir/jail.conf" 2>/dev/null || return 0

    for jail_file in "$config_dir/jail.local" "$config_dir/jail.d/"*.conf "$config_dir/jail.d/"*.local; do
        [[ -f "$jail_file" ]] || continue
        if awk '
            /^[[:space:]]*\[/ { section = $0 }
            section ~ /\[(DEFAULT|sshd)\]/ && /^[[:space:]]*(backend|logpath)[[:space:]]*=/ { custom = 1 }
            END { exit !custom }
        ' "$jail_file"; then
            return 0
        fi
    done

    if ! /usr/bin/python3 -c 'from systemd import journal' > /dev/null 2>&1; then
        apt-get install -y python3-systemd || return 1
    fi
    printf '[sshd]\nbackend = systemd\n' > "$override"
}

start_iplimit_jail() {
    if fail2ban-client ping > /dev/null 2>&1; then
        fail2ban-client reload --if-exists 3x-ipl || return 1
    else
        configure_default_sshd_backend /etc/fail2ban /var/log/auth.log || return 1
        if [[ $release == "alpine" ]]; then
            rc-service fail2ban start && rc-update add fail2ban || return 1
        else
            systemctl start fail2ban && systemctl enable fail2ban || return 1
        fi
    fi
    fail2ban-client status 3x-ipl > /dev/null 2>&1
}

apply_iplimit_preference() {
    local choice="$1"
    persist_fail2ban_preference "$choice" || {
        LOGE "Could not save the IP Limit preference." "无法保存 IP 限制的设置"
        return 1
    }
    export XUI_ENABLE_FAIL2BAN="$choice"
}

install_iplimit() {
    if apply_iplimit_preference true && setup_fail2ban_iplimit; then
        if check_status; then restart 0; fi
    else
        LOGE "IP Limit setup did not finish." "IP 限制设置未完成"
    fi
    before_show_menu
}

iplimit_can_uninstall() {
    local status dump jails
    status=$(LC_ALL=C fail2ban-client status 2>/dev/null) || return 1
    jails=$(sed -nE 's/^.*Jail list:[[:space:]]*//p' <<< "$status")
    [[ "$jails" == "3x-ipl" ]] || return 1
    dump=$(LC_ALL=C fail2ban-client -d 2>/dev/null) || return 1
    jails=$(grep -E "^\[['\"]add['\"]," <<< "$dump")
    # Require a known dump containing only the managed jail before removing the package.
    [[ "$jails" == "['add', '3x-ipl', "* && "$jails" != *$'\n'* ]]
}

remove_iplimit_jail() {
    if fail2ban-client status 3x-ipl > /dev/null 2>&1; then
        fail2ban-client stop 3x-ipl || return 1
    fi
    iplimit_remove_conflicts || return 1
    rm -f -- /etc/fail2ban/filter.d/3x-ipl.conf /etc/fail2ban/action.d/3x-ipl.conf /etc/fail2ban/jail.d/3x-ipl.conf
}

remove_iplimit() {
    msg "${green}\t1.${plain} Only remove IP Limit configurations" "${green}\t1.${plain} 仅删除 IP 限制配置"
    msg "${green}\t2.${plain} Uninstall Fail2ban and IP Limit" "${green}\t2.${plain} 卸载 Fail2ban 和 IP 限制"
    msg "${green}\t0.${plain} Back to Main Menu" "${green}\t0.${plain} 返回主菜单"
    local num uninstall_package=false
    read -rp "$(L "Choose an option (a running panel will restart to apply the change): " \
        "请输入选项（正在运行的面板将重启，使更改生效）：")" num
    case "$num" in
        1 | 2)
            if [[ "$num" == "2" ]] && iplimit_can_uninstall; then
                uninstall_package=true
            fi
            if ! apply_iplimit_preference false || ! remove_iplimit_jail; then
                LOGE "IP Limit removal did not finish." "IP 限制未能完全删除"
                return 1
            fi
            if [[ "$uninstall_package" == "true" ]]; then
                case "${release}" in
                    ubuntu | debian | armbian) apt-get remove -y fail2ban ;;
                    fedora | amzn | virtuozzo | rhel | almalinux | rocky | ol) dnf remove -y fail2ban ;;
                    centos)
                        if [[ "${VERSION_ID}" =~ ^7 ]]; then yum remove -y fail2ban; else dnf remove -y fail2ban; fi
                        ;;
                    arch | manjaro | parch) pacman -R --noconfirm fail2ban ;;
                    alpine) apk del fail2ban ;;
                    *) false ;;
                esac || LOGE "Could not uninstall Fail2ban." "无法卸载 Fail2ban"
            elif [[ "$num" == "2" ]]; then
                msg "Keeping Fail2ban because other jails are present or its configuration could not be verified." \
                    "已保留 Fail2ban：存在其他封禁规则，或无法确认其配置"
            fi
            if check_status; then restart 0; fi
            msg "${green}IP Limit removed. Future updates will respect this choice.${plain}\n" \
                "${green}IP 限制已删除，以后更新时会保持不变${plain}\n"
            before_show_menu
            ;;
        0)
            show_menu
            ;;
        *)
            msg "${red}Invalid option. Please select a valid number.${plain}\n" \
                "${red}选项无效，请输入正确的数字${plain}\n"
            remove_iplimit
            ;;
    esac
}

show_banlog() {
    local system_log="/var/log/fail2ban.log"

    msg "${green}Checking ban logs...${plain}\n" "${green}正在查看封禁日志…${plain}\n"

    if [[ $release == "alpine" ]]; then
        if [[ $(rc-service fail2ban status | grep -F 'status: started' -c) == 0 ]]; then
            msg "${red}Fail2ban service is not running!${plain}\n" "${red}Fail2ban 服务未运行${plain}\n"
            return 1
        fi
    else
        if ! systemctl is-active --quiet fail2ban; then
            msg "${red}Fail2ban service is not running!${plain}\n" "${red}Fail2ban 服务未运行${plain}\n"
            return 1
        fi
    fi

    if [[ -f "$system_log" ]]; then
        msg "${green}Recent system ban activities from fail2ban.log:${plain}" \
            "${green}fail2ban.log 中最近的封禁记录：${plain}"
        grep "3x-ipl" "$system_log" | grep -E "Ban|Unban" | tail -n 10 || msg "${yellow}No recent system ban activities found${plain}" \
            "${yellow}最近没有封禁记录${plain}"
        echo ""
    fi

    if [[ -f "${iplimit_banned_log_path}" ]]; then
        msg "${green}3X-IPL ban log entries:${plain}" "${green}3X-IPL 封禁日志：${plain}"
        if [[ -s "${iplimit_banned_log_path}" ]]; then
            grep -v "INIT" "${iplimit_banned_log_path}" | tail -n 10 || msg "${yellow}No ban entries found${plain}" \
                "${yellow}没有封禁记录${plain}"
        else
            msg "${yellow}Ban log file is empty${plain}" "${yellow}封禁日志为空${plain}"
        fi
    else
        msg "${red}Ban log file not found at: ${iplimit_banned_log_path}${plain}" \
            "${red}找不到封禁日志：${iplimit_banned_log_path}${plain}"
    fi

    msg "\n${green}Current jail status:${plain}" "\n${green}当前封禁状态：${plain}"
    fail2ban-client status 3x-ipl || msg "${yellow}Unable to get jail status${plain}" \
        "${yellow}无法获取封禁状态${plain}"
}

iplimit_ban_tools_present() {
    command -v iptables > /dev/null 2>&1 && command -v ip6tables > /dev/null 2>&1
}

# The 3x-ipl action bans with iptables and ip6tables, which Debian and Ubuntu do not
# install with fail2ban; without them a ban is listed by fail2ban and never applied.
ensure_iplimit_ban_tools() {
    iplimit_ban_tools_present && return 0
    case "${release}" in
        ubuntu | debian | armbian) apt-get update && apt-get install -y iptables ;;
        fedora | amzn | virtuozzo | rhel | almalinux | rocky | ol) dnf -y install iptables ;;
        centos)
            if [[ "${VERSION_ID}" =~ ^7 ]]; then yum -y install iptables; else dnf -y install iptables; fi
            ;;
        arch | manjaro | parch) pacman -Sy --noconfirm iptables ;;
        alpine) apk add iptables ;;
    esac
    if ! iplimit_ban_tools_present; then
        LOGE "IP Limit bans need iptables and ip6tables, which could not be installed." \
            "IP 限制需要 iptables 和 ip6tables，但安装失败"
        return 1
    fi
    # Bans recorded while the tools were missing get their rules when the jail restarts.
    if fail2ban-client status 3x-ipl > /dev/null 2>&1; then
        fail2ban-client restart 3x-ipl > /dev/null || return 1
    fi
}

create_iplimit_jails() {
    # Use default bantime if not passed => 30 minutes
    local bantime="${1:-30}"

    ensure_iplimit_ban_tools || return 1

    cat << EOF > /etc/fail2ban/jail.d/3x-ipl.conf || return 1
[3x-ipl]
enabled=true
backend=auto
filter=3x-ipl
action=3x-ipl
logpath=${iplimit_log_path}
maxretry=1
findtime=32
bantime=${bantime}m
EOF

    cat << EOF > /etc/fail2ban/filter.d/3x-ipl.conf || return 1
[Definition]
datepattern = ^%%Y/%%m/%%d %%H:%%M:%%S
failregex   = \[LIMIT_IP\]\s*Email\s*=\s*<F-USER>.+</F-USER>\s*\|\|\s*Disconnecting OLD IP\s*=\s*<ADDR>\s*\|\|\s*Timestamp\s*=\s*\d+
ignoreregex =
EOF

    # Ports to exempt from the ban so an over-limit proxy client can never lock
    # the administrator out of SSH or the panel. The ban still covers every other
    # TCP and UDP port (including all Xray inbounds, e.g. UDP-based Hysteria2), so
    # IP-limit keeps working for inbounds added later without regenerating these files.
    local ssh_ports
    ssh_ports=$(grep -oP '^[[:space:]]*Port[[:space:]]+\K[0-9]+' /etc/ssh/sshd_config 2>/dev/null | paste -sd, -)
    [[ -z "${ssh_ports}" ]] && ssh_ports="22"
    local panel_port
    panel_port=$(${xui_folder}/x-ui setting -show 2>/dev/null | grep -Eo 'port: .+' | awk '{print $2}')
    local exempt_ports="${ssh_ports}"
    [[ -n "${panel_port}" ]] && exempt_ports="${exempt_ports},${panel_port}"

    cat << EOF > /etc/fail2ban/action.d/3x-ipl.conf || return 1
[INCLUDES]
before = iptables-allports.conf

[Definition]
actionstart = <iptables> -N f2b-<name>
              <iptables> -A f2b-<name> -j <returntype>
              <iptables> -I <chain> -j f2b-<name>

actionstop = <iptables> -D <chain> -j f2b-<name>
             <actionflush>
             <iptables> -X f2b-<name>

actioncheck = <iptables> -n -L <chain> | grep -q 'f2b-<name>[ \t]'

actionban = <iptables> -I f2b-<name> 1 -s <ip> -p tcp -m multiport ! --dports <exemptports> -j <blocktype>
            <iptables> -I f2b-<name> 1 -s <ip> -p udp -m multiport ! --dports <exemptports> -j <blocktype>
            echo "\$(date +"%%Y/%%m/%%d %%H:%%M:%%S")   BAN   [Email] = <F-USER> [IP] = <ip> banned for <bantime> seconds." >> ${iplimit_banned_log_path}

actionunban = <iptables> -D f2b-<name> -s <ip> -p tcp -m multiport ! --dports <exemptports> -j <blocktype>
              <iptables> -D f2b-<name> -s <ip> -p udp -m multiport ! --dports <exemptports> -j <blocktype>
              echo "\$(date +"%%Y/%%m/%%d %%H:%%M:%%S")   UNBAN   [Email] = <F-USER> [IP] = <ip> unbanned." >> ${iplimit_banned_log_path}

[Init]
name = default
chain = INPUT
exemptports = ${exempt_ports}
EOF

    msg "${green}Ip Limit jail files created with a bantime of ${bantime} minutes.${plain}" \
        "${green}已创建 IP 限制的封禁规则，封禁时长 ${bantime} 分钟${plain}"
}

iplimit_remove_conflicts() {
    local jail_files=(
        /etc/fail2ban/jail.conf
        /etc/fail2ban/jail.local
    )

    local file temp
    for file in "${jail_files[@]}"; do
        [[ -f "$file" ]] && grep -Eq '^[[:space:]]*\[3x-ipl\]' "$file" || continue
        if [[ -L "$file" ]]; then
            file=$(readlink -f -- "$file") || return 1
        fi
        temp=$(mktemp "${file}.XXXXXX") || return 1
        if ! {
            cp -p -- "$file" "$temp" &&
                awk '/^[[:space:]]*\[/ { managed = ($0 ~ /^[[:space:]]*\[3x-ipl\]/) } !managed' "$file" > "$temp" &&
                mv -f -- "$temp" "$file"
        }; then
            rm -f -- "$temp"
            return 1
        fi
    done
}

SSH_port_forwarding() {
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
        msg "${yellow}Could not auto-detect server IP from any provider.${plain}" \
            "${yellow}无法自动获取服务器 IP${plain}"
        prompt_server_ipv4 || return 1
    fi

    local existing_webBasePath=$(panel_raw setting -show | grep -Eo 'webBasePath: .+' | awk '{print $2}')
    local existing_port=$(panel_raw setting -show | grep -Eo 'port: .+' | awk '{print $2}')
    local existing_listenIP=$(panel_raw setting -getListen | grep -Eo 'listenIP: .+' | awk '{print $2}')
    local existing_cert=$(panel_raw setting -getCert | grep -Eo 'cert: .+' | awk '{print $2}')
    local existing_key=$(panel_raw setting -getCert | grep -Eo 'key: .+' | awk '{print $2}')

    local config_listenIP=""
    local listen_choice=""

    if [[ -n "$existing_cert" && -n "$existing_key" ]]; then
        msg "${green}Panel is secure with SSL.${plain}" "${green}面板已启用 SSL${plain}"
        before_show_menu
    fi
    if [[ -z "$existing_cert" && -z "$existing_key" && (-z "$existing_listenIP" || "$existing_listenIP" == "0.0.0.0") ]]; then
        msg "\n${red}Warning: No Cert and Key found! The panel is not secure.${plain}" \
            "\n${red}警告：未配置证书和私钥，面板连接不安全${plain}"
        msg "Please obtain a certificate or set up SSH port forwarding." "请申请证书，或设置 SSH 端口转发"
    fi

    if [[ -n "$existing_listenIP" && "$existing_listenIP" != "0.0.0.0" && (-z "$existing_cert" && -z "$existing_key") ]]; then
        msg "\n${green}Current SSH Port Forwarding Configuration:${plain}" \
            "\n${green}当前的 SSH 端口转发设置：${plain}"
        msg "Standard SSH command:" "标准 SSH 命令："
        echo -e "${yellow}ssh -L 2222:${existing_listenIP}:${existing_port} root@${server_ip}${plain}"
        msg "\nIf using SSH key:" "\n使用 SSH 密钥时："
        echo -e "${yellow}ssh -i <sshkeypath> -L 2222:${existing_listenIP}:${existing_port} root@${server_ip}${plain}"
        msg "\nAfter connecting, access the panel at:" "\n连接后，通过以下地址访问面板："
        echo -e "${yellow}http://localhost:2222${existing_webBasePath}${plain}"
    fi

    msg "\nChoose an option:" "\n请选择操作："
    msg "${green}1.${plain} Set listen IP" "${green}1.${plain} 设置监听 IP"
    msg "${green}2.${plain} Clear listen IP" "${green}2.${plain} 清除监听 IP"
    msg "${green}0.${plain} Back to Main Menu" "${green}0.${plain} 返回主菜单"
    read -rp "$(L "Choose an option: " "请输入选项：")" num

    case "$num" in
        1)
            if [[ -z "$existing_listenIP" || "$existing_listenIP" == "0.0.0.0" ]]; then
                msg "\nNo listenIP configured. Choose an option:" "\n未设置监听 IP，请选择："
                msg "1. Use default IP (127.0.0.1)" "1. 使用默认 IP（127.0.0.1）"
                msg "2. Set a custom IP" "2. 自定义 IP"
                read -rp "$(L "Select an option (1 or 2): " "请输入选项（1 或 2）：")" listen_choice

                config_listenIP="127.0.0.1"
                [[ "$listen_choice" == "2" ]] && read -rp "$(L "Enter custom IP to listen on: " \
                    "请输入要监听的 IP：")" config_listenIP

                local set_output set_status=0
                set_output=$(panel_raw setting -listenIP "${config_listenIP}" 2>&1) || set_status=$?
                # The CLI refuses an address this server does not have, or one an inbound holds.
                if [[ "$set_status" != 0 ]] || ! grep -Fxq "listen ${config_listenIP} set successfully" <<< "${set_output}"; then
                    panel_words <<< "${set_output}"
                    LOGE "The listen IP was not set." "监听 IP 未设置"
                    return 1
                fi
                msg "${green}listen IP has been set to ${config_listenIP}.${plain}" \
                    "${green}监听 IP 已设为 ${config_listenIP}${plain}"
                msg "\n${green}SSH Port Forwarding Configuration:${plain}" "\n${green}SSH 端口转发设置：${plain}"
                msg "Standard SSH command:" "标准 SSH 命令："
                echo -e "${yellow}ssh -L 2222:${config_listenIP}:${existing_port} root@${server_ip}${plain}"
                msg "\nIf using SSH key:" "\n使用 SSH 密钥时："
                echo -e "${yellow}ssh -i <sshkeypath> -L 2222:${config_listenIP}:${existing_port} root@${server_ip}${plain}"
                msg "\nAfter connecting, access the panel at:" "\n连接后，通过以下地址访问面板："
                echo -e "${yellow}http://localhost:2222${existing_webBasePath}${plain}"
                restart
            else
                config_listenIP="${existing_listenIP}"
                msg "${green}Current listen IP is already set to ${config_listenIP}.${plain}" \
                    "${green}当前的监听 IP 已经是 ${config_listenIP}${plain}"
            fi
            ;;
        2)
            local cleared clear_status=0
            cleared=$(panel_raw setting -listenIP 0.0.0.0 2>&1) || clear_status=$?
            # Listening on every address is refused when an inbound holds the panel's port on one.
            if [[ "$clear_status" == 0 ]] && grep -Fxq "listen 0.0.0.0 set successfully" <<< "${cleared}"; then
                msg "${green}Listen IP has been cleared.${plain}" "${green}监听 IP 已清除${plain}"
                restart
            else
                panel_words <<< "${cleared}"
                LOGE "The listen IP was not cleared." "监听 IP 未清除"
                return 1
            fi
            ;;
        0)
            show_menu
            ;;
        *)
            msg "${red}Invalid option. Please select a valid number.${plain}\n" \
                "${red}选项无效，请输入正确的数字${plain}\n"
            SSH_port_forwarding
            ;;
    esac
}

# PostgreSQL service management (for panels configured with XUI_DB_TYPE=postgres).

postgresql_installed() {
    command -v pg_lsclusters > /dev/null 2>&1 || command -v psql > /dev/null 2>&1 || command -v postgres > /dev/null 2>&1
}

# Prints "VER CLUSTER" of the first configured cluster on Debian-style installs (e.g. "16 main").
pg_cluster_info() {
    if command -v pg_lsclusters > /dev/null 2>&1; then
        pg_lsclusters 2> /dev/null | awk '$1 ~ /^[0-9]+$/ {print $1, $2; exit}'
    fi
}

# Resolves the systemd unit used to manage the PostgreSQL server.
pg_systemd_unit() {
    local info ver cluster
    info="$(pg_cluster_info)"
    if [[ -n "$info" ]]; then
        ver="${info%% *}"
        cluster="${info##* }"
        echo "postgresql@${ver}-${cluster}"
    elif [[ -f "/usr/lib/systemd/system/postgresql-${PG_TARGET_MAJOR}.service" ]]; then
        echo "postgresql-${PG_TARGET_MAJOR}"
    else
        echo "postgresql"
    fi
}

postgresql_status() {
    if ! postgresql_installed; then
        LOGE "PostgreSQL does not appear to be installed on this system." "当前系统没有安装 PostgreSQL"
        return 1
    fi
    if command -v pg_lsclusters > /dev/null 2>&1; then
        pg_lsclusters
    else
        systemctl status "$(pg_systemd_unit)" --no-pager
    fi
    echo ""
    if command -v ss > /dev/null 2>&1; then
        local listening
        listening=$(ss -ltnp 2> /dev/null | grep ':5432')
        if [[ -n "$listening" ]]; then
            msg "${green}PostgreSQL is listening on port 5432:${plain}" \
                "${green}PostgreSQL 正在监听 5432 端口：${plain}"
            echo "$listening"
        else
            msg "${red}Nothing is listening on port 5432 - the database is not running.${plain}" \
                "${red}5432 端口没有监听，数据库未运行${plain}"
        fi
    fi
}

postgresql_start() {
    pg_require_installed || return 1
    if [[ $release == "alpine" ]]; then
        rc-service postgresql start
    else
        systemctl start "$(pg_systemd_unit)"
    fi
    sleep 1
    postgresql_status
}

postgresql_stop() {
    pg_require_installed || return 1
    if [[ $release == "alpine" ]]; then
        rc-service postgresql stop
    else
        systemctl stop "$(pg_systemd_unit)"
    fi
    LOGI "PostgreSQL stop signal sent." "已发送 PostgreSQL 停止信号"
}

postgresql_restart() {
    pg_require_installed || return 1
    if [[ $release == "alpine" ]]; then
        rc-service postgresql restart
    else
        systemctl restart "$(pg_systemd_unit)"
    fi
    sleep 1
    postgresql_status
}

postgresql_enable() {
    pg_require_installed || return 1
    if [[ $release == "alpine" ]]; then
        rc-update add postgresql default
    else
        systemctl enable "$(pg_systemd_unit)"
    fi
    if [[ $? == 0 ]]; then
        LOGI "PostgreSQL set to start automatically on boot." "PostgreSQL 已启用开机自启"
    else
        LOGE "Failed to enable PostgreSQL autostart." "PostgreSQL 开机自启启用失败"
    fi
}

postgresql_log() {
    pg_require_installed || return 1
    local info ver cluster logfile
    info="$(pg_cluster_info)"
    if [[ -n "$info" ]]; then
        ver="${info%% *}"
        cluster="${info##* }"
        logfile="/var/log/postgresql/postgresql-${ver}-${cluster}.log"
    fi
    if [[ -n "$logfile" && -f "$logfile" ]]; then
        tail -n 40 "$logfile"
    elif command -v journalctl > /dev/null 2>&1; then
        journalctl -u "$(pg_systemd_unit)" -n 40 --no-pager
    else
        LOGE "No PostgreSQL log found." "没有找到 PostgreSQL 日志"
    fi
}

pg_require_installed() {
    if ! postgresql_installed; then
        LOGE "PostgreSQL is not installed. Use option 1 (Install PostgreSQL) in this menu first." \
            "未安装 PostgreSQL，请先选择本菜单第 1 项安装"
        return 1
    fi
}

# Completely removes the PostgreSQL server and ALL of its databases from the system.
# Gated behind an explicit confirmation because this is system-wide and irreversible:
# any other application sharing this PostgreSQL instance loses its data too. Mirrors the
# package names used by pg_install_local() so the right packages are removed per distro.
purge_postgresql() {
    echo ""
    msg "${yellow}This panel was using PostgreSQL.${plain}" "${yellow}面板使用的是 PostgreSQL${plain}"
    msg "${red}WARNING:${plain} purging removes the PostgreSQL server and ${red}ALL${plain} of its databases on" \
        "${red}警告：${plain}清除 PostgreSQL 会删除服务器程序，以及这台机器上的${red}全部${plain}数据库，"
    msg "this machine, including any used by other applications. This cannot be undone." \
        "包括其他程序正在使用的数据库，且无法恢复"
    confirm "$(L "Also purge PostgreSQL and delete all of its data?" "是否同时清除 PostgreSQL 及其全部数据？")" "n"
    if [[ $? != 0 ]]; then
        LOGI "Left PostgreSQL installed; its data was not removed." "已保留 PostgreSQL 及其数据"
        return 0
    fi

    if [[ $release == "alpine" ]]; then
        rc-service postgresql stop 2> /dev/null
        rc-update del postgresql 2> /dev/null
    else
        systemctl stop "$(pg_systemd_unit)" 2> /dev/null
        systemctl disable "$(pg_systemd_unit)" 2> /dev/null
    fi

    local pgdg_pkgs=()
    command -v rpm > /dev/null 2>&1 && mapfile -t pgdg_pkgs < <(rpm -qa --qf '%{NAME}\n' "postgresql${PG_TARGET_MAJOR}*")
    case "${release}" in
        ubuntu | debian | armbian)
            apt-get -y --purge remove 'postgresql*'
            apt-get -y autoremove --purge
            ;;
        fedora | amzn | virtuozzo | rhel | almalinux | rocky | ol)
            dnf remove -y postgresql postgresql-server postgresql-contrib "${pgdg_pkgs[@]}"
            ;;
        centos)
            if [[ "${VERSION_ID}" =~ ^7 ]]; then
                yum remove -y postgresql postgresql-server postgresql-contrib
            else
                dnf remove -y postgresql postgresql-server postgresql-contrib "${pgdg_pkgs[@]}"
            fi
            ;;
        arch | manjaro | parch)
            pacman -Rns --noconfirm postgresql
            ;;
        opensuse-tumbleweed | opensuse-leap)
            zypper -q remove -y postgresql postgresql-server postgresql-contrib
            ;;
        alpine)
            apk del postgresql postgresql-contrib postgresql-client
            ;;
        *)
            LOGE "Unsupported distro for automatic PostgreSQL purge: ${release}. Remove it manually." \
                "不支持在 ${release} 上自动清除 PostgreSQL，请手动删除"
            return 1
            ;;
    esac

    rm -rf /var/lib/postgresql /var/lib/pgsql /var/lib/postgres /etc/postgresql
    LOGI "PostgreSQL has been purged." "PostgreSQL 已清除"
}

# RHEL-family initdb writes pg_hba.conf host rules with ident auth, which
# compares the OS username against the Postgres role and always rejects the
# randomly generated panel role over TCP (#5806). Prepend password-auth rules
# scoped to the panel database; first match wins, and md5 also accepts
# scram-sha-256-stored verifiers, so this works on every supported distro.
# Mirrors pg_ensure_hba_password_auth() from install.sh.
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

# Installs a local PostgreSQL server and creates a dedicated xui user/database.
# Progress goes to stderr; on success the connection DSN is printed to stdout so
# callers can capture it. Mirrors install_postgres_local() from install.sh, so the
# panel can be set up without re-running the remote install script.
pg_install_local() {
    local pg_user pg_pass pg_db pg_host pg_port
    pg_pass=$(gen_random_string 24)
    pg_db="xui"
    pg_host="127.0.0.1"
    pg_port="5432"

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
                command install -d -o postgres -g postgres -m 700 /var/lib/pgsql/data >&2 || return 1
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

    echo "postgres://${pg_user}:${pg_pass_enc}@${pg_host}:${pg_port}/${pg_db}?sslmode=disable"
    return 0
}

# Installs the PostgreSQL client tools (pg_dump/pg_restore) used by in-panel backup.
pg_ensure_client() {
    if command -v pg_dump > /dev/null 2>&1 && command -v pg_restore > /dev/null 2>&1; then
        return 0
    fi
    msg "${yellow}Installing PostgreSQL client tools (pg_dump/pg_restore)...${plain}" \
        "${yellow}正在安装 PostgreSQL 客户端工具（pg_dump/pg_restore）…${plain}" >&2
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

# Prints the major version of the installed pg_restore, or nothing when absent.
pg_client_major() {
    command -v pg_restore > /dev/null 2>&1 || return 1
    pg_restore --version 2> /dev/null | grep -oE '[0-9]+' | head -n 1
}

# Installs or upgrades the PostgreSQL client tools (pg_dump/pg_restore) so their
# major version is at least $1 (e.g. 17); with no argument any installed version
# is accepted. Falls back to the official PostgreSQL package repository when the
# distribution one is too old. Restoring a panel backup made by a newer pg_dump
# needs this:   x-ui pgclient <major>
pg_upgrade_client() {
    local want="$1" have
    if [[ -n "$want" && ! "$want" =~ ^[0-9]+$ ]]; then
        LOGE "Invalid PostgreSQL major version '${want}' (expected a number like 17)." \
            "PostgreSQL 主版本号无效：${want}（应为数字，例如 17）"
        return 1
    fi
    have=$(pg_client_major)
    if [[ -n "$have" ]]; then
        if [[ -z "$want" || "$have" -ge "$want" ]]; then
            LOGI "PostgreSQL client tools are already installed (version ${have})." \
                "PostgreSQL 客户端工具已安装（版本 ${have}）"
            return 0
        fi
        LOGI "Installed PostgreSQL client tools are version ${have}; version ${want} or newer is required." \
            "已安装的 PostgreSQL 客户端工具为版本 ${have}，需要 ${want} 或更高"
    fi
    if [[ "${running_in_docker}" == "true" ]]; then
        LOGI "Note: packages installed inside the container are lost when the container is recreated." \
            "注意：在容器内安装的软件包，重新创建容器后会丢失"
    fi
    case "${release}" in
        ubuntu | debian | armbian)
            apt-get update >&2 || return 1
            if [[ -z "$want" ]]; then
                apt-get install -y -q postgresql-client >&2 || return 1
            elif ! apt-get install -y -q "postgresql-client-${want}" >&2; then
                LOGI "postgresql-client-${want} is not in the distribution repositories; adding the official PostgreSQL apt repository..." \
                    "系统仓库中没有 postgresql-client-${want}，正在添加 PostgreSQL 官方 apt 仓库…"
                apt-get install -y -q postgresql-common ca-certificates gnupg >&2 || return 1
                /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y >&2 || return 1
                apt-get install -y -q "postgresql-client-${want}" >&2 || return 1
            fi
            ;;
        fedora | amzn | virtuozzo | rhel | almalinux | rocky | ol | centos)
            local pkg_mgr="dnf"
            command -v dnf > /dev/null 2>&1 || pkg_mgr="yum"
            if [[ -z "$want" ]]; then
                "$pkg_mgr" install -y -q postgresql >&2 || return 1
            elif ! "$pkg_mgr" install -y -q "postgresql${want}" >&2; then
                local elver
                elver=$(rpm -E %rhel 2> /dev/null)
                if [[ ! "$elver" =~ ^[0-9]+$ ]]; then
                    LOGE "Could not determine the Enterprise Linux release; install the PostgreSQL ${want} client tools manually." \
                        "无法确定 Enterprise Linux 的版本，请手动安装 PostgreSQL ${want} 客户端工具"
                    return 1
                fi
                LOGI "postgresql${want} is not in the enabled repositories; adding the official PostgreSQL yum repository..." \
                    "已启用的仓库中没有 postgresql${want}，正在添加 PostgreSQL 官方 yum 仓库…"
                "$pkg_mgr" install -y "https://download.postgresql.org/pub/repos/yum/reporpms/EL-${elver}-$(uname -m)/pgdg-redhat-repo-latest.noarch.rpm" >&2 || return 1
                if [[ "$pkg_mgr" == "dnf" ]]; then
                    dnf -qy module disable postgresql >&2 || true
                fi
                "$pkg_mgr" install -y -q "postgresql${want}" >&2 || return 1
            fi
            ;;
        arch | manjaro | parch)
            pacman -Sy --noconfirm postgresql >&2 || return 1
            ;;
        opensuse-tumbleweed | opensuse-leap)
            if [[ -z "$want" ]] || ! zypper -q install -y "postgresql${want}" >&2; then
                zypper -q install -y postgresql >&2 || return 1
            fi
            ;;
        alpine)
            if [[ -z "$want" ]] || ! apk add --no-cache "postgresql${want}-client" >&2; then
                apk add --no-cache postgresql-client >&2 || return 1
            fi
            ;;
        *)
            LOGE "Unsupported OS '${release}'; install the PostgreSQL client tools manually." \
                "不支持在 ${release} 上自动安装，请手动安装 PostgreSQL 客户端工具"
            return 1
            ;;
    esac
    hash -r 2> /dev/null
    have=$(pg_client_major)
    if [[ -n "$want" && ( -z "$have" || "$have" -lt "$want" ) && -x "/usr/pgsql-${want}/bin/pg_restore" ]]; then
        ln -sf "/usr/pgsql-${want}/bin/pg_dump" /usr/local/bin/pg_dump
        ln -sf "/usr/pgsql-${want}/bin/pg_restore" /usr/local/bin/pg_restore
        hash -r 2> /dev/null
        have=$(pg_client_major)
    fi
    if [[ -z "$have" ]]; then
        LOGE "pg_dump/pg_restore are still unavailable after installation." "安装后仍找不到 pg_dump/pg_restore"
        return 1
    fi
    if [[ -n "$want" && "$have" -lt "$want" ]]; then
        LOGE "PostgreSQL client tools are version ${have} after installation but ${want} or newer is required; install them manually." \
            "安装后的 PostgreSQL 客户端工具为版本 ${have}，需要 ${want} 或更高，请手动安装"
        return 1
    fi
    LOGI "PostgreSQL client tools are ready (version ${have})." "PostgreSQL 客户端工具已就绪（版本 ${have}）"
    return 0
}

# Writes XUI_DB_TYPE/XUI_DB_DSN into the service env file, preserving other entries.
pg_write_env() {
    local dsn="$1" envfile
    envfile="$(xui_env_file_path)"
    command install -d -m 755 "$(dirname "$envfile")"
    touch "$envfile"
    sed -i '/^XUI_DB_TYPE=/d; /^XUI_DB_DSN=/d' "$envfile"
    {
        echo "XUI_DB_TYPE=postgres"
        echo "XUI_DB_DSN=${dsn}"
    } >> "$envfile"
    chmod 600 "$envfile"
}

pg_install_server_action() {
    if postgresql_installed; then
        LOGI "PostgreSQL already appears to be installed on this system." "当前系统已安装 PostgreSQL"
        confirm "$(L "Run setup anyway (ensures the xui database/user exist)?" \
            "仍要运行安装程序吗？这会确保 xui 数据库和用户存在")" "n" || return 0
    fi
    LOGI "Installing PostgreSQL server and creating a dedicated user/database..." \
        "正在安装 PostgreSQL 服务器，并创建专用的用户和数据库…"
    local dsn
    dsn=$(pg_install_local)
    if [[ $? -ne 0 || -z "$dsn" ]]; then
        LOGE "PostgreSQL installation failed." "PostgreSQL 安装失败"
        return 1
    fi
    PG_LAST_DSN="$dsn"
    pg_ensure_client || LOGE "Could not install pg_dump/pg_restore (panel DB backup may be unavailable)." \
        "无法安装 pg_dump/pg_restore，面板的数据库备份可能不可用"
    echo ""
    LOGI "PostgreSQL is installed and ready." "PostgreSQL 安装完成"
    msg "${green}Connection DSN:${plain} ${dsn}" "${green}连接 DSN：${plain} ${dsn}"
    msg "${yellow}Use option 2 to migrate your SQLite data and switch the panel to PostgreSQL.${plain}" \
        "${yellow}选择第 2 项可迁移 SQLite 数据，并将面板切换到 PostgreSQL${plain}"
}

# Copies the current SQLite data into PostgreSQL, then switches the panel over.
migrate_to_postgres() {
    if [[ ! -x "${xui_folder}/x-ui" ]]; then
        LOGE "Normx is not installed." "面板未安装"
        return 1
    fi
    echo ""
    msg "${yellow}This copies your current SQLite data into a PostgreSQL database,${plain}" \
        "${yellow}将把当前的 SQLite 数据复制到 PostgreSQL 数据库，${plain}"
    msg "${yellow}then switches the panel to PostgreSQL and restarts it.${plain}" \
        "${yellow}然后让面板改用 PostgreSQL 并重启${plain}"
    msg "${red}Any existing panel tables in the destination will be cleared and overwritten.${plain}" \
        "${red}目标数据库中已有的面板数据表会被清空并覆盖${plain}"
    confirm "$(L "Continue?" "是否继续？")" "n" || return 0

    local dsn="" pg_mode
    if [[ -n "$PG_LAST_DSN" ]]; then
        msg "A PostgreSQL database was created in this session:" "本次运行中创建了一个 PostgreSQL 数据库："
        echo -e "  ${green}${PG_LAST_DSN}${plain}"
        confirm "$(L "Migrate into this database?" "迁移到这个数据库吗？")" "y" && dsn="$PG_LAST_DSN"
    fi

    if [[ -z "$dsn" ]]; then
        echo ""
        msg "${green}\t1.${plain} Install PostgreSQL locally and create a dedicated user/db (recommended)" \
            "${green}\t1.${plain} 在本机安装 PostgreSQL，并创建专用的用户和数据库（推荐）"
        msg "${green}\t2.${plain} Use an existing PostgreSQL server (enter DSN)" \
            "${green}\t2.${plain} 使用已有的 PostgreSQL 服务器（填写 DSN）"
        read -rp "$(L "Choose [1]: " "请选择 [1]：")" pg_mode
        pg_mode="${pg_mode:-1}"
        if [[ "$pg_mode" == "2" ]]; then
            while [[ -z "$dsn" ]]; do
                read -rp "$(L "Enter PostgreSQL DSN (postgres://user:pass@host:port/dbname?sslmode=disable): " \
                    "请输入 PostgreSQL DSN（postgres://user:pass@host:port/dbname?sslmode=disable）：")" dsn
                dsn="${dsn// /}"
            done
        else
            LOGI "Installing PostgreSQL locally (this may take a moment)..." \
                "正在本机安装 PostgreSQL，可能需要一些时间…"
            dsn=$(pg_install_local)
            if [[ $? -ne 0 || -z "$dsn" ]]; then
                LOGE "PostgreSQL installation failed. Aborting migration." "PostgreSQL 安装失败，迁移已中止"
                return 1
            fi
            PG_LAST_DSN="$dsn"
        fi
    fi

    pg_ensure_client || LOGE "Could not install pg_dump/pg_restore (in-panel DB backup/restore may be unavailable)." \
        "无法安装 pg_dump/pg_restore，面板内的数据库备份和恢复可能不可用"

    LOGI "Stopping panel to take a consistent snapshot..." "正在停止面板，以便生成一致的快照…"
    stop 0 > /dev/null 2>&1

    echo ""
    LOGI "Migrating data into PostgreSQL..." "正在将数据迁移到 PostgreSQL…"
    if ! panel_cli migrate-db --dsn "$dsn"; then
        LOGE "Migration failed. The panel was NOT switched to PostgreSQL." "迁移失败，面板没有切换到 PostgreSQL"
        start 0 > /dev/null 2>&1
        return 1
    fi

    pg_write_env "$dsn"
    LOGI "Wrote database settings to $(xui_env_file_path) (XUI_DB_TYPE=postgres)." \
        "数据库设置已写入 $(xui_env_file_path)（XUI_DB_TYPE=postgres）"
    LOGI "Restarting panel on PostgreSQL..." "正在使用 PostgreSQL 重启面板…"
    restart 0
    sleep 1
    if check_status; then
        LOGI "Migration complete. The panel is now running on PostgreSQL." "迁移完成，面板已改用 PostgreSQL"
    else
        LOGE "Panel did not come up. Check logs (main menu option 17). Your SQLite data is left intact." \
            "面板没有启动，请查看日志（主菜单第 17 项）。SQLite 数据保持不变"
    fi
}

pg_setup_auto_maintenance() {
    if [[ $EUID -ne 0 ]]; then
        LOGE "Run this option as root (sudo normx)." "请使用 root 权限运行（sudo normx）"
        return 1
    fi
    if [[ ! -x "${xui_folder}/x-ui" ]]; then
        LOGE "Normx is not installed at ${xui_folder}/x-ui." "${xui_folder}/x-ui 不存在，面板未安装"
        return 1
    fi
    local setup_script="${xui_folder}/scripts/install-postgres-maintenance.sh"
    if [[ ! -f "$setup_script" ]]; then
        local self_dir
        self_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
        if [[ -f "${self_dir}/scripts/install-postgres-maintenance.sh" ]]; then
            setup_script="${self_dir}/scripts/install-postgres-maintenance.sh"
        else
            LOGE "Maintenance setup script not found at ${setup_script}. Update Normx first." \
                "找不到维护脚本 ${setup_script}，请先更新面板"
            return 1
        fi
    fi

    echo ""
    msg "${green}=== PostgreSQL Automatic Maintenance Setup ===${plain}" \
        "${green}=== PostgreSQL 自动维护设置 ===${plain}"
    bash "$setup_script" --status || true
    echo ""
    msg "${yellow}This prepares local PostgreSQL 16-18 (Debian/Ubuntu with systemd) for optional${plain}" \
        "${yellow}将为本机的 PostgreSQL 16-18（使用 systemd 的 Debian/Ubuntu）做好准备，${plain}"
    msg "${yellow}automatic public.clients compaction:${plain}" "${yellow}以便自动整理 public.clients 表：${plain}"
    msg "  - Verifies the active local PostgreSQL target and restricted owner role" \
        "  - 检查正在使用的本机 PostgreSQL，以及权限受限的所有者角色"
    msg "  - Installs matching pg_repack (>=1.5.3) and pgstattuple from configured apt sources if missing" \
        "  - 缺少 pg_repack（>=1.5.3）或 pgstattuple 时，从已配置的 apt 源安装对应版本"
    msg "  - Applies restricted owner-mode grants, data-directory helper, and minimal --x traversal ACLs" \
        "  - 设置所有者模式的受限权限、数据目录辅助工具和最小的 --x 访问权限"
    msg "  - Enrolls the unprivileged xui-pg-maintenance runner, enables the 1-minute systemd timer," \
        "  - 登记非特权用户 xui-pg-maintenance，启用每分钟运行一次的 systemd 定时器，"
    msg "    verifies runner readiness, and enables automatic maintenance (preserving schedule, default 03:00)" \
        "    确认可以正常运行后启用自动维护（保留已有的时间，默认 03:00）"
    msg "${yellow}No compaction is forced during setup; scheduled compaction runs only when thresholds are met.${plain}" \
        "${yellow}设置过程中不会立即整理，只有达到阈值时才会按计划整理${plain}"
    echo ""
    confirm "$(L "Continue with PostgreSQL automatic maintenance setup?" \
        "是否继续设置 PostgreSQL 自动维护？")" "n" || return 0

    if bash "$setup_script" --provision --enable-timer --enable-setting; then
        echo ""
        LOGI "PostgreSQL automatic maintenance is configured and enabled." "PostgreSQL 自动维护已设置并启用"
        return 0
    fi
    echo ""
    LOGE "PostgreSQL automatic maintenance setup did not complete. Review the error above; no unsafe changes were forced." \
        "PostgreSQL 自动维护设置未完成，请查看上面的错误。没有强行进行不安全的更改"
    return 1
}

postgresql_menu() {
    msg "${green}\t 1.${plain} ${green}Install${plain} PostgreSQL (server + client + xui db)" \
        "${green}\t 1.${plain} ${green}安装${plain} PostgreSQL（服务器、客户端和 xui 数据库）"
    msg "${green}\t 2.${plain} Migrate SQLite ${green}->${plain} PostgreSQL" \
        "${green}\t 2.${plain} 从 SQLite ${green}迁移到${plain} PostgreSQL"
    msg "${green}\t 3.${plain} Status (clusters & port 5432)" "${green}\t 3.${plain} 状态（集群和 5432 端口）"
    msg "${green}\t 4.${plain} ${green}Start${plain} PostgreSQL" "${green}\t 4.${plain} ${green}启动${plain} PostgreSQL"
    msg "${green}\t 5.${plain} ${red}Stop${plain} PostgreSQL" "${green}\t 5.${plain} ${red}停止${plain} PostgreSQL"
    msg "${green}\t 6.${plain} Restart PostgreSQL" "${green}\t 6.${plain} 重启 PostgreSQL"
    msg "${green}\t 7.${plain} ${green}Enable${plain} Autostart on boot" \
        "${green}\t 7.${plain} ${green}启用${plain}开机自启"
    msg "${green}\t 8.${plain} View PostgreSQL Log" "${green}\t 8.${plain} 查看 PostgreSQL 日志"
    msg "${green}\t 9.${plain} Convert SQLite ${green}.db <-> .dump${plain}" \
        "${green}\t 9.${plain} 转换 SQLite ${green}.db <-> .dump${plain}"
    msg "${green}\t10.${plain} Install/Upgrade client tools (pg_dump/pg_restore)" \
        "${green}\t10.${plain} 安装/升级客户端工具（pg_dump/pg_restore）"
    msg "${green}\t11.${plain} ${green}Setup & Enable${plain} Automatic Maintenance" \
        "${green}\t11.${plain} ${green}配置并启用${plain}自动维护"
    msg "${green}\t 0.${plain} Back to Main Menu" "${green}\t 0.${plain} 返回主菜单"
    read -rp "$(L "Choose an option: " "请输入选项：")" choice
    case "$choice" in
        0)
            show_menu
            ;;
        1)
            pg_install_server_action
            postgresql_menu
            ;;
        2)
            migrate_to_postgres
            postgresql_menu
            ;;
        3)
            postgresql_status
            postgresql_menu
            ;;
        4)
            postgresql_start
            postgresql_menu
            ;;
        5)
            postgresql_stop
            postgresql_menu
            ;;
        6)
            postgresql_restart
            postgresql_menu
            ;;
        7)
            postgresql_enable
            postgresql_menu
            ;;
        8)
            postgresql_log
            postgresql_menu
            ;;
        9)
            migrate_db_prompt
            postgresql_menu
            ;;
        10)
            read -rp "$(L "Required PostgreSQL major version (empty = any): " \
                "需要的 PostgreSQL 主版本号（留空表示不限）：")" pg_client_ver
            pg_upgrade_client "$pg_client_ver"
            postgresql_menu
            ;;
        11)
            pg_setup_auto_maintenance
            postgresql_menu
            ;;
        *)
            msg "${red}Invalid option. Please select a valid number.${plain}\n" \
                "${red}选项无效，请输入正确的数字${plain}\n"
            postgresql_menu
            ;;
    esac
}

# Convert between the panel's SQLite database and a portable .dump (SQL text)
# file using the bundled x-ui binary. With no arguments it dumps the installed
# panel database; an optional second argument overrides the output path.
#   x-ui migrateDB [file.db|file.dump] [output]
migrate_db() {
    local input="$1" output="$2"
    local default_db="/etc/x-ui/x-ui.db"
    local bin="${xui_folder}/x-ui"

    [[ -z "$input" ]] && input="$default_db"

    if [[ ! -x "$bin" ]]; then
        LOGE "x-ui binary not found at ${bin}. Is the panel installed?" "找不到面板程序 ${bin}，请确认面板已安装"
        return 1
    fi

    if ! "$bin" migrate-db -h 2>&1 | grep -q -- '-dump'; then
        LOGE "This version of Normx does not support .db <-> .dump conversion yet." \
            "当前版本还不支持 .db <-> .dump 转换"
        LOGE "Update the panel first (normx update) to a version with 'migrate-db --dump/--restore'." \
            "请先更新面板（normx update），新版本支持 migrate-db --dump/--restore"
        return 1
    fi

    if [[ ! -f "$input" ]]; then
        LOGE "Input file not found: ${input}" "找不到输入文件：${input}"
        msg "Usage: ${green}normx migrateDB [file.db|file.dump] [output]${plain}" \
            "用法：${green}normx migrateDB [file.db|file.dump] [output]${plain}"
        return 1
    fi

    local mode
    case "$input" in
        *.db | *.sqlite | *.sqlite3)
            mode="dump"
            ;;
        *.dump | *.sql)
            mode="restore"
            ;;
        *)
            if head -c 16 "$input" | grep -q "SQLite format 3"; then
                mode="dump"
            else
                mode="restore"
            fi
            ;;
    esac

    if [[ "$mode" == "dump" ]]; then
        [[ -z "$output" ]] && output="${input%.*}.dump"
        if [[ -f "$output" ]]; then
            confirm "$(L "Output ${output} already exists and will be overwritten. Continue?" \
                "${output} 已存在，将被覆盖。是否继续？")" "n" || return 0
        fi
        LOGI "Dumping SQLite database to SQL text:" "正在将 SQLite 数据库导出为 SQL 文本："
        echo -e "  ${green}${input}${plain} -> ${green}${output}${plain}"
        if panel_cli migrate-db --src "$input" --dump "$output"; then
            LOGI "Done. Wrote ${output}." "完成，已写入 ${output}"
        else
            LOGE "Dump failed." "导出失败"
            return 1
        fi
    else
        [[ -z "$output" ]] && output="${input%.*}.db"
        if [[ "$output" == "$default_db" ]] && check_status > /dev/null 2>&1; then
            LOGE "Refusing to restore into the live database (${default_db}) while Normx is running." \
                "面板运行时，不能恢复到正在使用的数据库（${default_db}）"
            LOGE "Stop the panel first (normx stop) or choose a different output path." \
                "请先停止面板（normx stop），或选择其他输出路径"
            return 1
        fi
        if [[ -f "$output" ]]; then
            confirm "$(L "Output ${output} already exists and will be overwritten. Continue?" \
                "${output} 已存在，将被覆盖。是否继续？")" "n" || return 0
            rm -f "$output"
        fi
        LOGI "Rebuilding SQLite database from SQL text:" "正在从 SQL 文本重建 SQLite 数据库："
        echo -e "  ${green}${input}${plain} -> ${green}${output}${plain}"
        if panel_cli migrate-db --restore "$input" --out "$output"; then
            LOGI "Done. Created ${output}." "完成，已创建 ${output}"
        else
            LOGE "Restore failed." "恢复失败"
            rm -f "$output"
            return 1
        fi
    fi
}

# Interactive wrapper around migrate_db for the menu: prompts for the paths and
# lets migrate_db auto-detect the direction.
migrate_db_prompt() {
    local default_db="/etc/x-ui/x-ui.db"
    local input output
    msg "Convert between a SQLite ${green}.db${plain} and a portable ${green}.dump${plain} (direction auto-detected)." \
        "在 SQLite ${green}.db${plain} 和可移植的 ${green}.dump${plain} 之间转换（自动判断方向）"
    read -rp "$(L "Input file [${default_db}]: " "输入文件 [${default_db}]：")" input
    input="${input:-$default_db}"
    read -rp "$(L "Output file (leave empty to auto-name next to input): " \
        "输出文件（留空则在输入文件旁自动命名）：")" output
    migrate_db "$input" "$output"
}

change_language() {
    case "${1:-}" in
        "") ask_language || return 1 ;;
        zh | en) save_language "$1" || return 1 ;;
        *)
            LOGE "Usage: normx lang [zh|en]" "用法：normx lang [zh|en]"
            return 1
            ;;
    esac
    # XUI_LANG, or a console without Chinese glyphs, outranks the saved choice.
    if [[ "$(cat "$language_file")" == "$language" ]]; then
        LOGI "Language: English" "语言：中文"
    else
        LOGI "Saved. This terminal keeps showing English" "已保存，当前终端仍显示中文"
    fi
}

show_usage() {
    msg "┌─────────────────────────────────────────────────────────────────┐
│  ${blue}Normx control menu usages (subcommands):${plain}                       │
│                                                                 │
│  ${blue}normx${plain}                       - Admin Management Script          │
│  ${blue}normx start${plain}                 - Start                            │
│  ${blue}normx stop${plain}                  - Stop                             │
│  ${blue}normx restart${plain}               - Restart                          │
│  ${blue}normx restart-xray${plain}          - Restart Xray                     │
│  ${blue}normx status${plain}                - Current Status                   │
│  ${blue}normx settings${plain}              - Current Settings                 │
│  ${blue}normx enable${plain}                - Enable Autostart on OS Startup   │
│  ${blue}normx disable${plain}               - Disable Autostart on OS Startup  │
│  ${blue}normx log${plain}                   - Check logs                       │
│  ${blue}normx banlog${plain}                - Check Fail2ban ban logs          │
│  ${blue}normx update${plain}                - Update                           │
│  ${blue}normx update-dev${plain}            - Update to Dev channel (latest)   │
│  ${blue}normx update-all-geofiles${plain}   - Update all geo files             │
│  ${blue}normx migrateDB [file]${plain}      - Convert .db <-> .dump (SQLite)   │
│  ${blue}normx pgclient [ver]${plain}        - Upgrade pg_dump/pg_restore tools │
│  ${blue}normx lang [zh|en]${plain}          - 语言 / Language                  │
│  ${blue}normx legacy${plain}                - Legacy version                   │
│  ${blue}normx install${plain}               - Install                          │
│  ${blue}normx uninstall${plain}             - Uninstall                        │
└─────────────────────────────────────────────────────────────────┘" "┌─────────────────────────────────────────────────────────────────┐
│  ${blue}Normx 命令：${plain}                                                   │
│                                                                 │
│  ${blue}normx${plain}                       - 管理菜单                         │
│  ${blue}normx start${plain}                 - 启动                             │
│  ${blue}normx stop${plain}                  - 停止                             │
│  ${blue}normx restart${plain}               - 重启                             │
│  ${blue}normx restart-xray${plain}          - 重启 Xray                        │
│  ${blue}normx status${plain}                - 当前状态                         │
│  ${blue}normx settings${plain}              - 当前设置                         │
│  ${blue}normx enable${plain}                - 启用开机自启                     │
│  ${blue}normx disable${plain}               - 停用开机自启                     │
│  ${blue}normx log${plain}                   - 查看日志                         │
│  ${blue}normx banlog${plain}                - 查看 Fail2ban 封禁日志           │
│  ${blue}normx update${plain}                - 更新                             │
│  ${blue}normx update-dev${plain}            - 更新到开发版（最新提交）         │
│  ${blue}normx update-all-geofiles${plain}   - 更新全部 Geo 数据                │
│  ${blue}normx migrateDB [file]${plain}      - 转换 .db <-> .dump（SQLite）     │
│  ${blue}normx pgclient [ver]${plain}        - 升级 pg_dump/pg_restore          │
│  ${blue}normx lang [zh|en]${plain}          - 语言 / Language                  │
│  ${blue}normx legacy${plain}                - 安装指定版本                     │
│  ${blue}normx install${plain}               - 安装                             │
│  ${blue}normx uninstall${plain}             - 卸载                             │
└─────────────────────────────────────────────────────────────────┘"
}

show_menu() {
    msg "
╔────────────────────────────────────────────────╗
│  ${green}Normx Panel Management Script${plain}                 │
│   ${green}0.${plain} Exit Script                               │
│────────────────────────────────────────────────│
│   ${green}1.${plain} Install                                   │
│   ${green}2.${plain} Update                                    │
│   ${green}3.${plain} Update to Dev Channel (latest commit)     │
│   ${green}4.${plain} Update Menu                               │
│   ${green}5.${plain} Legacy Version                            │
│   ${green}6.${plain} Uninstall                                 │
│────────────────────────────────────────────────│
│   ${green}7.${plain} Reset Username & Password                 │
│   ${green}8.${plain} Reset Web Base Path                       │
│   ${green}9.${plain} Reset Settings                            │
│  ${green}10.${plain} Change Port                               │
│  ${green}11.${plain} View Current Settings                     │
│────────────────────────────────────────────────│
│  ${green}12.${plain} Start                                     │
│  ${green}13.${plain} Stop                                      │
│  ${green}14.${plain} Restart                                   │
│  ${green}15.${plain} Restart Xray                              │
│  ${green}16.${plain} Check Status                              │
│  ${green}17.${plain} Logs Management                           │
│────────────────────────────────────────────────│
│  ${green}18.${plain} Enable Autostart                          │
│  ${green}19.${plain} Disable Autostart                         │
│────────────────────────────────────────────────│
│  ${green}20.${plain} SSL Certificate Management                │
│  ${green}21.${plain} Cloudflare SSL Certificate                │
│  ${green}22.${plain} IP Limit Management                       │
│  ${green}23.${plain} Firewall Management                       │
│  ${green}24.${plain} SSH Port Forwarding Management            │
│  ${green}25.${plain} PostgreSQL Management                     │
│────────────────────────────────────────────────│
│  ${green}26.${plain} Enable BBR                                │
│  ${green}27.${plain} Update Geo Files                          │
│  ${green}28.${plain} Speedtest by Ookla                        │
│  ${green}29.${plain} Librespeed                                │
│────────────────────────────────────────────────│
│  ${green}30.${plain} 语言 / Language                           │
╚────────────────────────────────────────────────╝" "
╔────────────────────────────────────────────────╗
│  ${green}Normx 管理菜单${plain}                                │
│   ${green}0.${plain} 退出                                      │
│────────────────────────────────────────────────│
│   ${green}1.${plain} 安装                                      │
│   ${green}2.${plain} 更新                                      │
│   ${green}3.${plain} 更新到开发版（最新提交）                  │
│   ${green}4.${plain} 更新菜单                                  │
│   ${green}5.${plain} 安装指定版本                              │
│   ${green}6.${plain} 卸载                                      │
│────────────────────────────────────────────────│
│   ${green}7.${plain} 重置用户名和密码                          │
│   ${green}8.${plain} 重置面板路径                              │
│   ${green}9.${plain} 重置设置                                  │
│  ${green}10.${plain} 修改端口                                  │
│  ${green}11.${plain} 查看当前设置                              │
│────────────────────────────────────────────────│
│  ${green}12.${plain} 启动                                      │
│  ${green}13.${plain} 停止                                      │
│  ${green}14.${plain} 重启                                      │
│  ${green}15.${plain} 重启 Xray                                 │
│  ${green}16.${plain} 查看状态                                  │
│  ${green}17.${plain} 日志管理                                  │
│────────────────────────────────────────────────│
│  ${green}18.${plain} 启用开机自启                              │
│  ${green}19.${plain} 停用开机自启                              │
│────────────────────────────────────────────────│
│  ${green}20.${plain} SSL 证书管理                              │
│  ${green}21.${plain} Cloudflare SSL 证书                       │
│  ${green}22.${plain} IP 限制管理                               │
│  ${green}23.${plain} 防火墙管理                                │
│  ${green}24.${plain} SSH 端口转发管理                          │
│  ${green}25.${plain} PostgreSQL 管理                           │
│────────────────────────────────────────────────│
│  ${green}26.${plain} 启用 BBR                                  │
│  ${green}27.${plain} 更新 Geo 数据                             │
│  ${green}28.${plain} Ookla 测速                                │
│  ${green}29.${plain} LibreSpeed 测速                           │
│────────────────────────────────────────────────│
│  ${green}30.${plain} 语言 / Language                           │
╚────────────────────────────────────────────────╝"
    echo
    show_status
    echo && read -rp "$(L "Please enter your selection [0-30]: " "请输入选项 [0-30]：")" num

    case "${num}" in
        0)
            exit 0
            ;;
        1)
            check_uninstall && install_panel
            ;;
        2)
            check_install && update
            ;;
        3)
            check_install && update_dev
            ;;
        4)
            check_install && update_menu
            ;;
        5)
            check_install && legacy_version
            ;;
        6)
            check_install && uninstall
            ;;
        7)
            check_install && reset_user
            ;;
        8)
            check_install && reset_webbasepath
            ;;
        9)
            check_install && reset_config
            ;;
        10)
            check_install && set_port
            ;;
        11)
            check_install && check_config
            ;;
        12)
            check_install && start
            ;;
        13)
            check_install && stop
            ;;
        14)
            check_install && restart
            ;;
        15)
            check_install && restart_xray
            ;;
        16)
            check_install && status
            ;;
        17)
            check_install && show_log
            ;;
        18)
            check_install && enable
            ;;
        19)
            check_install && disable
            ;;
        20)
            ssl_cert_issue_main
            ;;
        21)
            ssl_cert_issue_CF
            ;;
        22)
            iplimit_main
            ;;
        23)
            firewall_menu
            ;;
        24)
            SSH_port_forwarding
            ;;
        25)
            postgresql_menu
            ;;
        26)
            bbr_menu
            ;;
        27)
            update_geo
            ;;
        28)
            run_speedtest
            ;;
        29)
            run_librespeed
            ;;
        30)
            change_language
            show_menu
            ;;
        *)
            LOGE "Please enter the correct number [0-30]" "请输入 0-30 之间的数字"
            ;;
    esac
}

if [[ $# -gt 0 ]]; then
    case $1 in
        "start")
            check_install 0 && start 0
            ;;
        "stop")
            check_install 0 && stop 0
            ;;
        "restart")
            check_install 0 && restart 0
            ;;
        "restart-xray")
            check_install 0 && restart_xray 0
            ;;
        "status")
            check_install 0 && status 0
            ;;
        "settings")
            check_install 0 && check_config 0
            ;;
        "enable")
            check_install 0 && enable 0
            ;;
        "disable")
            check_install 0 && disable 0
            ;;
        "log")
            check_install 0 && show_log 0
            ;;
        "banlog")
            check_install 0 && show_banlog 0
            ;;
        "setup-fail2ban")
            setup_fail2ban_for_lifecycle "${2:-update}"
            ;;
        "update")
            check_install 0 && update 0
            ;;
        "update-dev")
            check_install 0 && update_dev 0
            ;;
        "legacy")
            check_install 0 && legacy_version 0
            ;;
        "install")
            check_uninstall 0 && install_panel 0
            ;;
        "uninstall")
            check_install 0 && uninstall 0
            ;;
        "update-all-geofiles")
            geo_updated=0
            if check_install 0 && update_all_geofiles 0; then
                [[ $geo_updated -eq 0 ]] || restart 0
            fi
            ;;
        "migrateDB")
            migrate_db "$2" "$3"
            ;;
        "pgclient")
            pg_upgrade_client "$2"
            ;;
        "lang")
            change_language "${2:-}"
            ;;
        *) show_usage ;;
    esac
else
    show_menu
fi
