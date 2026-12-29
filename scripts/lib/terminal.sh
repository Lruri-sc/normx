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
