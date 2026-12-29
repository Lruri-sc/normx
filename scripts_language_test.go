package main

import (
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
	"unicode"

	"golang.org/x/text/width"

	"github.com/mhsanaei/3x-ui/v3/internal/database"
	"github.com/mhsanaei/3x-ui/v3/internal/database/dbtest"
	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
	"github.com/mhsanaei/3x-ui/v3/internal/pgmaintenance"
	"github.com/mhsanaei/3x-ui/v3/internal/web/service/panel"
)

func readScript(t *testing.T, path string) string {
	t.Helper()
	source, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return string(source)
}

// terminalHelpers lets a function taken out of a script print the English half of its messages,
// and keeps the normx link inside the test's own $TEST_ROOT/bin.
func terminalHelpers(t *testing.T) string {
	t.Helper()
	return strings.NewReplacer(
		"/usr/bin/", "$TEST_ROOT/bin/",
		"/etc/x-ui/language", "${TEST_ROOT:-/nonexistent}/x-ui/language",
	).Replace(readScript(t, "scripts/lib/terminal.sh")) + "\nlanguage=en\n"
}

func requireNormxCommand(t *testing.T, root string) {
	t.Helper()
	menu, err := os.Stat(filepath.Join(root, "bin/x-ui"))
	if err != nil {
		t.Fatal(err)
	}
	if linked, err := os.Stat(filepath.Join(root, "bin/normx")); err != nil || !os.SameFile(menu, linked) {
		t.Errorf("normx does not run the menu that was installed (%v)", err)
	}
}

// languageDriver runs the helpers against a scratch copy of /etc/x-ui/language.
func languageDriver(t *testing.T) string {
	t.Helper()
	return "set -u\nred= green= yellow= blue= plain=\n" +
		strings.ReplaceAll(readScript(t, "scripts/lib/terminal.sh"), "/etc/x-ui/language", "$TEST_ROOT/x-ui/language")
}

func seedLanguage(t *testing.T, root, saved string) {
	t.Helper()
	if saved == "" {
		return
	}
	if err := os.MkdirAll(filepath.Join(root, "x-ui"), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "x-ui", "language"), []byte(saved+"\n"), 0o600); err != nil {
		t.Fatal(err)
	}
}

func savedLanguage(t *testing.T, root string) string {
	t.Helper()
	return strings.TrimSpace(readInstallerLog(t, filepath.Join(root, "x-ui", "language")))
}

// The refusal of a non-root run is the first thing each script says, so it shows the language they start in.
func TestScriptsStartInTheChosenLanguage(t *testing.T) {
	bash := requireBash(t)
	const chinese, english = "root 权限", "root"
	for _, script := range []string{"x-ui.sh", "install.sh", "update.sh"} {
		source := readScript(t, script)
		check := strings.Index(source, "\n[[ $EUID -ne 0 ]]")
		if check < 0 {
			t.Fatalf("%s: missing the root check", script)
		}
		rest := strings.ReplaceAll(source[check+1:], "\\\n", "")
		head := source[:check+1] + rest[:strings.Index(rest, "\n")+1]
		head = strings.NewReplacer("$EUID", "1000", "/etc/x-ui/language", "$TEST_ROOT/x-ui/language").Replace(head)

		for _, tc := range []struct{ name, saved, term, lang, want string }{
			{"nothing chosen yet", "", "xterm-256color", "", "zh"},
			{"English saved", "en", "xterm-256color", "", "en"},
			{"Chinese saved", "zh", "xterm-256color", "", "zh"},
			{"a console without Chinese glyphs", "zh", "linux", "", "en"},
			{"XUI_LANG beats the saved choice", "zh", "xterm-256color", "en_US.UTF-8", "en"},
			{"XUI_LANG beats the console rule", "en", "linux", "zh_CN.UTF-8", "zh"},
		} {
			t.Run(script+"/"+tc.name, func(t *testing.T) {
				root := t.TempDir()
				seedLanguage(t, root, tc.saved)
				out, exit := runInstallerDriver(t, bash, head, "", root, isolatedInstallerEnv(t, "", root,
					"TEST_ROOT="+root, "TERM="+tc.term, "XUI_LANG="+tc.lang,
					"XUI_UPDATE_STATUS_FILE="+filepath.Join(root, "status.json")))
				if exit == 0 || !strings.Contains(out, english) {
					t.Fatalf("exit = %d, want the refusal of a non-root run:\n%s", exit, out)
				}
				got := "en"
				if strings.Contains(out, chinese) {
					got = "zh"
				}
				if got != tc.want {
					t.Fatalf("spoke %s, want %s:\n%s", got, tc.want, out)
				}
			})
		}
	}
}

func TestFirstRunSettlesTheLanguage(t *testing.T) {
	bash := requireBash(t)
	const question = "语言 / Language"
	driver := languageDriver(t) + "detect_language\nsettle_language \"$TEST_UNATTENDED\"\necho \"now:$language\"\n"

	for _, tc := range []struct {
		name, saved, term, lang, unattended, input string
		asked                                      int
		want, wantSaved                            string
	}{
		{name: "asks somebody new", input: "2\n", asked: 1, want: "en", wantSaved: "en"},
		{name: "enter takes Chinese", input: "\n", asked: 1, want: "zh", wantSaved: "zh"},
		{name: "asks again after a wrong answer", input: "3\nenglish\n2\n", asked: 1, want: "en", wantSaved: "en"},
		{name: "a closed input decides nothing", input: "", asked: 1, want: "zh"},
		{name: "never asks twice", saved: "en", input: "1\n", want: "en", wantSaved: "en"},
		{name: "nobody is there to answer", unattended: "1", input: "2\n", want: "zh"},
		{name: "XUI_LANG answers for nobody", unattended: "1", lang: "en", want: "en", wantSaved: "en"},
		{name: "XUI_LANG answers instead of asking", lang: "en", input: "1\n", want: "en", wantSaved: "en"},
		{name: "XUI_LANG leaves an earlier choice alone", saved: "zh", lang: "en", want: "en", wantSaved: "zh"},
		{name: "a console without Chinese glyphs is not asked", term: "linux", input: "1\n", want: "en"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			root := t.TempDir()
			seedLanguage(t, root, tc.saved)
			if tc.term == "" {
				tc.term = "xterm-256color"
			}
			if tc.unattended == "" {
				tc.unattended = "0"
			}
			out, exit := runInstallerDriver(t, bash, driver, tc.input, root, isolatedInstallerEnv(t, "", root,
				"TEST_ROOT="+root, "TEST_UNATTENDED="+tc.unattended, "TERM="+tc.term, "XUI_LANG="+tc.lang))
			if exit != 0 {
				t.Fatalf("exit = %d:\n%s", exit, out)
			}
			if got := strings.Count(out, question); got != tc.asked {
				t.Errorf("asked %d times, want %d:\n%s", got, tc.asked, out)
			}
			if !strings.HasSuffix(out, "now:"+tc.want+"\n") {
				t.Errorf("want %s in use:\n%s", tc.want, out)
			}
			if got := savedLanguage(t, root); got != tc.wantSaved {
				t.Errorf("saved %q, want %q", got, tc.wantSaved)
			}
		})
	}
}

// menuLanguageDriver is the menu with everything but the language switch stubbed out.
func menuLanguageDriver(t *testing.T) string {
	t.Helper()
	return languageDriver(t) + "detect_language\n" + `LOGE() { L "$@"; echo; }
LOGI() { L "$@"; echo; }
show_status() { :; }
` + scriptFunction(t, "x-ui.sh", "change_language")
}

func TestMenuSwitchesLanguage(t *testing.T) {
	bash := requireBash(t)
	driver := menuLanguageDriver(t) + scriptFunction(t, "x-ui.sh", "show_menu") + "show_menu\n"
	root := t.TempDir()
	out, exit := runInstallerDriver(t, bash, driver, "30\n2\n0\n", root,
		isolatedInstallerEnv(t, "", root, "TEST_ROOT="+root, "TERM=xterm"))
	if exit != 0 {
		t.Fatalf("exit = %d:\n%s", exit, out)
	}
	before, after, ok := strings.Cut(out, "语言 / Language\n")
	if !ok {
		t.Fatalf("option 30 did not ask for a language:\n%s", out)
	}
	if !strings.Contains(before, "退出") || strings.Contains(before, "Exit") {
		t.Errorf("the first menu is not in Chinese:\n%s", before)
	}
	if !strings.Contains(after, "Exit") || strings.Contains(after, "退出") {
		t.Errorf("the menu did not come back in English:\n%s", after)
	}
	if got := savedLanguage(t, root); got != "en" {
		t.Errorf("saved %q, want en", got)
	}
}

func TestLangCommand(t *testing.T) {
	bash := requireBash(t)
	const marker = "\nif [[ $# -gt 0 ]]; then\n"
	source := readScript(t, "x-ui.sh")
	start := strings.Index(source, marker)
	if start < 0 {
		t.Fatal("x-ui.sh: missing CLI dispatch block")
	}
	for _, tc := range []struct {
		name, args, term, input, want, wantSaved string
		wantExit                                 int
	}{
		{name: "to English", args: "lang en", want: "English", wantSaved: "en"},
		{name: "to Chinese", args: "lang zh", want: "语言：中文", wantSaved: "zh"},
		{name: "asks without a name", args: "lang", input: "2\n", want: "English", wantSaved: "en"},
		{name: "refuses a language it does not have", args: "lang fr", want: "lang [zh|en]", wantExit: 1},
		{name: "says when the console cannot follow", args: "lang zh", term: "linux", want: "keeps showing English", wantSaved: "zh"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if tc.term == "" {
				tc.term = "xterm"
			}
			root := t.TempDir()
			driver := menuLanguageDriver(t) + "set -- " + tc.args + "\n" + source[start+1:]
			out, exit := runInstallerDriver(t, bash, driver, tc.input, root,
				isolatedInstallerEnv(t, "", root, "TEST_ROOT="+root, "TERM="+tc.term))
			if exit != tc.wantExit || !strings.Contains(out, tc.want) {
				t.Errorf("exit = %d, want %d with %q in:\n%s", exit, tc.wantExit, tc.want, out)
			}
			if got := savedLanguage(t, root); got != tc.wantSaved {
				t.Errorf("saved %q, want %q", got, tc.wantSaved)
			}
		})
	}
}

func TestNormxCommandIsTheMenu(t *testing.T) {
	bash := requireBash(t)
	const menu, foreign = "the menu", "somebody else's program"

	for _, tc := range []struct {
		name  string
		setup func(t *testing.T, bin string)
		want  string
	}{
		{"new install", func(*testing.T, string) {}, menu},
		{"already linked", func(t *testing.T, bin string) {
			if err := os.Symlink(filepath.Join(bin, "x-ui"), filepath.Join(bin, "normx")); err != nil {
				t.Fatal(err)
			}
		}, menu},
		{"another program holds the name", func(t *testing.T, bin string) {
			writeInstallerTestExecutable(t, filepath.Join(bin, "normx"), foreign)
		}, foreign},
		{"no menu to point at", func(t *testing.T, bin string) {
			if err := os.Remove(filepath.Join(bin, "x-ui")); err != nil {
				t.Fatal(err)
			}
		}, ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			root := realTempDir(t)
			bin := filepath.Join(root, "bin")
			writeInstallerTestExecutable(t, filepath.Join(bin, "x-ui"), menu)
			tc.setup(t, bin)
			out, exit := runInstallerDriver(t, bash, "link_normx_command\n", "", root, isolatedInstallerEnv(t, "", root, "TEST_ROOT="+root))
			if exit != 0 {
				t.Fatalf("exit = %d:\n%s", exit, out)
			}
			if got := readInstallerLog(t, filepath.Join(bin, "normx")); got != tc.want {
				t.Errorf("normx holds %q, want %q", got, tc.want)
			}
			if _, err := os.Lstat(filepath.Join(bin, "normx")); (err == nil) != (tc.want != "") {
				t.Errorf("normx present = %v, want %v", err == nil, tc.want != "")
			}
		})
	}
}

// Run as normx, $0 is only the link: removing it used to be all an uninstall would have done.
func TestUninstallRemovesBothCommands(t *testing.T) {
	bash := requireBash(t)
	for _, tc := range []struct {
		name, runAs string
		foreign     bool
	}{
		{"run as x-ui", "x-ui", false},
		{"run as normx", "normx", false},
		{"another program holds the name", "x-ui", true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			root := realTempDir(t)
			bin := filepath.Join(root, "bin")
			menu, link := filepath.Join(bin, "x-ui"), filepath.Join(bin, "normx")
			writeInstallerTestExecutable(t, menu, "#!"+bash+"\n"+terminalHelpers(t)+strings.ReplaceAll(
				scriptFunction(t, "x-ui.sh", "delete_script"), "/usr/bin/", "$TEST_ROOT/bin/")+"delete_script\n")
			if tc.foreign {
				writeInstallerTestExecutable(t, link, "somebody else's program")
			} else if err := os.Symlink(menu, link); err != nil {
				t.Fatal(err)
			}
			out, _ := runInstallerDriver(t, bash, filepath.Join(bin, tc.runAs), "", root, isolatedInstallerEnv(t, "", root, "TEST_ROOT="+root))
			if _, err := os.Lstat(menu); !os.IsNotExist(err) {
				t.Errorf("x-ui survived the uninstall:\n%s", out)
			}
			if _, err := os.Lstat(link); (err == nil) != tc.foreign {
				t.Errorf("normx present = %v, want %v:\n%s", err == nil, tc.foreign, out)
			}
		})
	}
}

func displayWidth(s string) int {
	n := 0
	for _, r := range s {
		switch width.LookupRune(r).Kind() {
		case width.EastAsianWide, width.EastAsianFullwidth:
			n += 2
		default:
			n++
		}
	}
	return n
}

// A Chinese character takes two columns, so a frame padded by counting characters comes out ragged.
func TestFramesLineUpInBothLanguages(t *testing.T) {
	bash := requireBash(t)
	for _, tc := range []struct{ script, function, input string }{
		{"x-ui.sh", "show_menu", "0\n"},
		{"x-ui.sh", "show_usage", ""},
		{"install.sh", "show_usage", ""},
		{"update.sh", "show_usage", ""},
	} {
		for _, language := range []string{"zh", "en"} {
			t.Run(tc.script+"/"+tc.function+"/"+language, func(t *testing.T) {
				dir := t.TempDir()
				driver := "red= green= yellow= blue= plain=\nshow_status() { :; }\nlanguage=" + language + "\n" + scriptFunction(t, tc.script, tc.function) + tc.function + "\n"
				out, _ := runInstallerDriver(t, bash, driver, tc.input, dir, isolatedInstallerEnv(t, "", dir))
				rows, want := 0, 0
				for line := range strings.Lines(out) {
					line = strings.TrimSuffix(line, "\n")
					if !strings.ContainsAny(line, "│─") {
						continue
					}
					if rows++; rows == 1 {
						want = displayWidth(line)
					}
					if got := displayWidth(line); got != want {
						t.Errorf("%d columns, want %d: %s", got, want, line)
					}
				}
				if rows < 10 {
					t.Fatalf("found %d framed rows:\n%s", rows, out)
				}
			})
		}
	}
}

// realPanelCLI returns a runner for drivers that call the panel's real command line.
func realPanelCLI(t *testing.T, root string) func(driver string) (string, int) {
	t.Helper()
	bash := requireBash(t)
	writeInstallerTestExecutable(t, filepath.Join(root, "x-ui"), "#!/usr/bin/env bash\nIFS=$'\\x1f'\n"+
		listenCLIHelperEnv+`="$*" exec "$TEST_REAL" -test.run='^TestListenIPCLIHelper$'`+"\n")
	return func(driver string) (string, int) {
		return runInstallerDriver(t, bash, driver, "", root,
			append(os.Environ(), append(scratchDBEnv, "xui_folder="+root, "TEST_REAL="+os.Args[0],
				"XUI_DB_FOLDER="+root, "XUI_LOG_FOLDER="+root, "XUI_BIN_FOLDER="+root)...))
	}
}

// The scripts match the panel's English answers word for word, so the Chinese is only put on for the screen.
func TestPanelAnswersAreShownInTheChosenLanguage(t *testing.T) {
	run := realPanelCLI(t, t.TempDir())
	show := func(t *testing.T, language, args string) (string, int) {
		t.Helper()
		return run("language=" + language + "\npanel_cli " + args + " 2> /dev/null\n")
	}
	const certificate = "面板证书文件已设置\n面板私钥文件已设置\n订阅证书文件已设置\n订阅私钥文件已设置\n"

	for _, tc := range []struct {
		args, want string
		wantExit   int
	}{
		{"migrate", "开始迁移数据库…\n数据库迁移完成\n", 0},
		{"setting -show", "当前面板设置：\n警告：面板未启用 SSL，连接未加密\n默认登录凭据：使用中\n端口：2053\n面板路径：/\n", 0},
		{"setting -port 23456", "端口已设为 23456\n", 0},
		{"setting -username kevin -password not-the-default", "用户名和密码已更新\n", 0},
		{"setting -webBasePath /panel/", "面板路径已设置\n", 0},
		{"setting -resetTwoFactor", "双重验证已关闭\n", 0},
		{"cert -webCert /tmp/a.crt -webCertKey /tmp/a.key", certificate, 0},
		{"setting -show", "当前面板设置：\n面板已启用 SSL\n默认登录凭据：未使用\n端口：23456\n面板路径：/panel/\n", 0},
		{"cert -reset", certificate, 0},
		{"setting -reset", "设置已恢复默认\n", 0},
	} {
		if got, exit := show(t, "zh", tc.args); got != tc.want || exit != tc.wantExit {
			t.Errorf("x-ui %s: exit = %d, want %d; shows\n%swant\n%s", tc.args, exit, tc.wantExit, got, tc.want)
		}
	}

	if got, _ := show(t, "en", "setting -port 23456"); got != "Port set successfully: 23456\n" {
		t.Errorf("in English the answer became %q", got)
	}
}

// The panel prints a refusal and logs it again, so an untranslated reason reaches the screen twice.
func TestPanelRefusalsGiveTheirReasonOnceInChinese(t *testing.T) {
	root := t.TempDir()
	dbtest.InitDB(t, filepath.Join(root, "x-ui.db"))
	office := &model.Inbound{
		UserId: 1, Remark: "Office", Tag: "in-8443", Port: 8443, Enable: true, Protocol: model.VLESS,
		Settings: `{"clients":[],"decryption":"none"}`, StreamSettings: `{"network":"tcp","security":"none"}`,
	}
	if err := database.GetDB().Create(office).Error; err != nil {
		t.Fatal(err)
	}
	if err := database.CloseDB(); err != nil {
		t.Fatal(err)
	}
	run := realPanelCLI(t, root)

	for _, tc := range []struct{ args, want string }{
		{"-port 70000", "端口设置失败：端口 70000 无效，请使用 1-65535 之间的端口\n"},
		{"-port 8443", "端口设置失败：端口 8443 已被入站 'Office' (#1) 占用\n"},
		{"-listenIP nope", "监听 IP 设置失败：\"nope\" 不是有效的 IP\n"},
		{"-listenIP 203.0.113.9", "监听 IP 设置失败：无法监听 203.0.113.9，请使用这台服务器已有的 IP\n"},
		{"-username " + strings.Repeat("u", panel.MaxUsernameLength+1) + " -password longer", fmt.Sprintf(
			"用户名和密码更新失败：用户名不能超过 %d 字节\n", panel.MaxUsernameLength)},
	} {
		got, _ := run("language=zh\nanswer=$(panel_raw setting " + tc.args + " 2>&1)\npanel_words <<< \"$answer\"\n")
		if got != tc.want {
			t.Errorf("x-ui setting %s shows\n%swant\n%s", tc.args, got, tc.want)
		}
	}
}

func TestResetReportsAnInboundOnTheDefaultPortInChinese(t *testing.T) {
	root := t.TempDir()
	dbtest.InitDB(t, filepath.Join(root, "x-ui.db"))
	if err := database.GetDB().Create(&model.Setting{Key: "webPort", Value: "23456"}).Error; err != nil {
		t.Fatal(err)
	}
	for _, port := range []int{2053, 2096} {
		if err := database.GetDB().Create(&model.Inbound{
			UserId: 1, Remark: fmt.Sprintf("Office %d", port), Tag: fmt.Sprintf("in-%d", port), Port: port, Enable: true,
			Protocol: model.VLESS, Settings: `{"clients":[],"decryption":"none"}`, StreamSettings: `{"network":"tcp","security":"none"}`,
		}).Error; err != nil {
			t.Fatal(err)
		}
	}
	if err := database.CloseDB(); err != nil {
		t.Fatal(err)
	}

	got, _ := realPanelCLI(t, root)("language=zh\npanel_cli setting -reset 2> /dev/null\n")
	const want = "设置已恢复默认\n" +
		"警告：入站 'Office 2053' (#1) 无法启动：端口 2053 已被面板占用\n" +
		"警告：入站 'Office 2096' (#2) 无法启动：端口 2096 已被面板的订阅服务占用\n" +
		"该入站或面板改用其他端口后，Xray 才能启动\n"
	if got != want {
		t.Errorf("a reset shows\n%swant\n%s", got, want)
	}
}

// The wording comes from the panel, so a line reworded there fails here instead of turning up in English.
func TestMaintenanceStatusReadsInChinese(t *testing.T) {
	bash := requireBash(t)
	const script = "scripts/install-postgres-maintenance.sh"
	driver := "set -euo pipefail\nlanguage=zh PANEL_BIN=$TEST_ROOT/panel UNIT_DIR=$TEST_ROOT\nlog() { msg \"$@\"; }\n" +
		"systemctl() { [[ $2 == *.timer ]] && { [[ $1 == is-enabled ]] && echo enabled || echo active; } || echo inactive; }\n" +
		scriptFunctions(t, script, "unit_state", "print_panel_status", "print_systemd_status") +
		"print_panel_status\nprint_systemd_status\n"

	for _, tc := range []struct {
		name  string
		st    pgmaintenance.HostStatus
		units bool
		want  string
	}{
		{"never set up", pgmaintenance.HostStatus{
			HostSupported: true, Backend: "postgres", ScheduleTime: "03:00", PanelStatus: pgmaintenance.StatusDisabled,
			MarkerState: "absent", PreflightReason: "role_verification_failed",
			PreflightGuidance: "could not verify PostgreSQL role privileges",
		}, false, `数据库：PostgreSQL
当前系统：支持
登记：未登记
自动维护：未启用（时间 03:00，服务器时区）
运行状态：未启用
定时检查：没有近期记录
预检查未通过：role_verification_failed
原因：could not verify PostgreSQL role privileges
定时器：未安装，未运行
维护服务：未运行
`},
		{"at work", pgmaintenance.HostStatus{
			HostSupported: true, Backend: "postgres", Enrolled: true, EnrolledMatchesDB: true, EnrolledMatchesPanel: true,
			EnrollmentHealthy: true, EnrolledDatabase: "xui", EnrolledPort: 5432, PgRepackVersion: "1.5.3", PgstattupleVersion: "1.5",
			SettingEnabled: true, ScheduleTime: "04:30", PanelStatus: pgmaintenance.StatusLastRunSuccess, RunnerObservedFresh: true,
			LastObservedUTC: "2026-12-28T20:31:00Z", LastSuccessUTC: "2026-12-27T20:30:00Z",
			LastOutcome: pgmaintenance.OutcomeNotDue, MarkerState: "absent", PreflightOK: true,
		}, true, `数据库：PostgreSQL
当前系统：支持
登记：已登记（数据库一致：是，用户表一致：是，状态正常：是）
登记的数据库：xui，端口 5432，pg_repack 1.5.3，pgstattuple 1.5
自动维护：已启用（时间 04:30，服务器时区）
运行状态：上次维护成功
定时检查：正常（最近一次：2026-12-28T20:31:00Z）
上次结果：未到维护时间
上次整理：2026-12-27T20:30:00Z
定时器：已启用，运行中
维护服务：未运行
`},
		{"interrupted", pgmaintenance.HostStatus{
			HostSupported: true, Backend: "postgres", Enrolled: true, EnrolledMatchesDB: true, EnrolledDatabase: "xui", EnrolledPort: 5432,
			PgRepackVersion: "1.5.3", PgstattupleVersion: "1.5", ScheduleTime: "03:00", PanelStatus: pgmaintenance.StatusRecoveryRequired,
			LastOutcome: pgmaintenance.OutcomeRecoveryRequired, LastReason: "cleanup_failed", MarkerState: "stale", RecoveryRequired: true, PreflightOK: true,
		}, true, `数据库：PostgreSQL
当前系统：支持
登记：已登记（数据库一致：是，用户表一致：否，状态正常：否）
登记的数据库：xui，端口 5432，pg_repack 1.5.3，pgstattuple 1.5
自动维护：未启用（时间 03:00，服务器时区）
运行状态：上次维护未完成
定时检查：没有近期记录
上次结果：需要恢复（cleanup_failed）
需要恢复：是（整理标记：已失效）
定时器：已启用，运行中
维护服务：未运行
`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			root := t.TempDir()
			var said strings.Builder
			writeMaintenanceStatus(&said, tc.st)
			writeInstallerTestExecutable(t, filepath.Join(root, "panel"), "#!/bin/sh\ncat <<'EOF'\n"+said.String()+"EOF\n")
			if tc.units {
				for _, unit := range []string{"3x-ui-pg-maintenance.timer", "3x-ui-pg-maintenance.service"} {
					if err := os.WriteFile(filepath.Join(root, unit), nil, 0o600); err != nil {
						t.Fatal(err)
					}
				}
			}
			if got, _ := runInstallerDriver(t, bash, driver, "", root, append(os.Environ(), "TEST_ROOT="+root)); got != tc.want {
				t.Errorf("shows\n%s\nwant\n%s", got, tc.want)
			}
		})
	}

	t.Run("on SQLite, on this machine", func(t *testing.T) {
		root := t.TempDir()
		st := pgmaintenance.InspectHostStatusWithConfig(t.Context(), "sqlite", "", nil)
		want := "\n原因：自动维护仅支持使用 systemd 的 Debian 和 Ubuntu，且不能在容器中运行\n"
		if st.HostSupported {
			want = "\n原因：面板使用的是 SQLite，自动维护仅用于本机的 PostgreSQL\n"
		}
		var said strings.Builder
		writeMaintenanceStatus(&said, st)
		writeInstallerTestExecutable(t, filepath.Join(root, "panel"), "#!/bin/sh\ncat <<'EOF'\n"+said.String()+"EOF\n")
		got, _ := runInstallerDriver(t, bash, driver, "", root, append(os.Environ(), "TEST_ROOT="+root))
		if !strings.Contains(got, want) {
			t.Errorf("shows\n%s\nwant the line\n%s", got, want)
		}
	})
}

// The panel logs every use of its database, and a menu entry can ask it five times over.
func TestPanelCommandsKeepRoutineLogsOffTheScreen(t *testing.T) {
	root := t.TempDir()
	run := realPanelCLI(t, root)
	screen := func(args string) string {
		t.Helper()
		out, exit := run("language=en\npanel_raw " + args + " 2>&1 > /dev/null\n")
		if exit != 0 {
			t.Fatalf("x-ui %s: exit = %d\n%s", args, exit, out)
		}
		return out
	}
	if got := screen("migrate"); got != "" {
		t.Errorf("a migration left log lines on the screen:\n%s", got)
	}
	panel, err := database.AcquireSQLiteMaintenance(t.Context(), filepath.Join(root, "x-ui.db"), false)
	if err != nil {
		t.Fatal(err)
	}
	if got := screen("setting -show"); got != "" {
		t.Errorf("a query beside the running panel left log lines on the screen:\n%s", got)
	}
	if err := panel.Close(); err != nil {
		t.Fatal(err)
	}

	if err := os.WriteFile(filepath.Join(root, "x-ui.db"), []byte(strings.Repeat("damaged ", 512)), 0o600); err != nil {
		t.Fatal(err)
	}
	if out, exit := run("language=en\npanel_raw migrate 2>&1 > /dev/null\n"); exit == 0 || !strings.Contains(out, "file is not a database") {
		t.Errorf("a damaged database: exit = %d, shows %q; want the reason", exit, out)
	}
}

// The update may be the first run that asks for a language, and it saves the answer from its own process.
func TestMenuFollowsALanguageChosenDuringTheUpdate(t *testing.T) {
	bash := requireBash(t)
	for _, function := range []string{"update", "update_dev", "install_panel"} {
		t.Run(function, func(t *testing.T) {
			root := t.TempDir()
			driver := languageDriver(t) + "detect_language\n" + `LOGE() { L "$@"; echo; }
LOGI() { L "$@"; echo; }
confirm() { return 0; }
refuse_update_in_docker_image() { return 1; }
before_show_menu() { echo "menu:$language"; }
start() { echo "menu:$language"; }
curl() { printf 'mkdir -p "$TEST_ROOT/x-ui"; echo en > "$TEST_ROOT/x-ui/language"\n'; }
` + scriptFunction(t, "x-ui.sh", function) + function + "\n"
			out, _ := runInstallerDriver(t, bash, driver, "", root,
				isolatedInstallerEnv(t, "", root, "TEST_ROOT="+root, "TERM=xterm"))
			if !strings.HasSuffix(out, "menu:en\n") {
				t.Errorf("the menu did not follow the choice:\n%s", out)
			}
		})
	}
}

// shellPiece steps over one character of a script, or over a whole quotation or expansion.
func shellPiece(s string, i int) int {
	switch {
	case s[i] == '\\':
		return i + 2
	case s[i] == '\'':
		return i + 2 + strings.IndexByte(s[i+1:], '\'')
	case s[i] == '"':
		return shellClose(s, i+1, '"')
	case strings.HasPrefix(s[i:], "$("):
		return shellClose(s, i+2, ')')
	case strings.HasPrefix(s[i:], "${"):
		return shellClose(s, i+2, '}')
	}
	return i + 1
}

func shellClose(s string, i int, closing byte) int {
	for s[i] != closing {
		switch {
		case closing != ')' && s[i] == '\'': // plain text inside double quotes
			i++
		case closing == ')' && s[i] == '(':
			i = shellClose(s, i+1, ')')
		default:
			i = shellPiece(s, i)
		}
	}
	return i + 1
}

// skipBlank steps over the blanks between two words, a continued line included.
func skipBlank(s string, i int) int {
	for {
		switch {
		case s[i] == ' ' || s[i] == '\t':
			i++
		case strings.HasPrefix(s[i:], "\\\n"):
			i += 2
		default:
			return i
		}
	}
}

var (
	shellFunction   = regexp.MustCompile(`(?m)^([\w-]+)\(\) \{`)
	shellVariable   = regexp.MustCompile(`\$\{?(\w+)`)
	messageColour   = regexp.MustCompile(`\$\{(?:red|green|yellow|blue|plain|nc)\}`)
	englishSentence = regexp.MustCompile(`[A-Za-z]{2,} [A-Za-z]{2,}`)
	copiedCommand   = regexp.MustCompile(`^\s*(?:docker|git|bash|ssh|PGPASSWORD=|export|-A|#)`)
)

func variablesIn(message string) []string {
	var names []string
	for _, match := range shellVariable.FindAllStringSubmatch(message, -1) {
		names = append(names, match[1])
	}
	slices.Sort(names)
	return names
}

// A message added in English only would turn up in the middle of a Chinese menu.
func TestEveryMessageHasBothLanguages(t *testing.T) {
	isHan := func(r rune) bool { return unicode.Is(unicode.Han, r) }
	for _, script := range []string{
		"x-ui.sh", "install.sh", "update.sh", "scripts/lib/ip-ssl.sh", "scripts/install-postgres-maintenance.sh",
	} {
		source, pairs := readScript(t, script), 0
		commands := `msg|L|LOG[A-Z]|_fail|die|log|(?:echo|printf|read)(?: -\w+)*`
		for _, function := range shellFunction.FindAllStringSubmatch(source, -1) {
			commands += "|" + function[1]
		}
		messageCommand := regexp.MustCompile(`(?:^|[\s;(!|&{])(` + commands + `)[ \t]+["']`)
		for _, at := range messageCommand.FindAllStringSubmatchIndex(source, -1) {
			if line := source[strings.LastIndex(source[:at[2]], "\n")+1 : at[2]]; strings.HasPrefix(strings.TrimSpace(line), "#") {
				continue
			}
			var words []string
			for i := at[1] - 1; source[i] == '"' || source[i] == '\''; {
				end := shellPiece(source, i)
				words = append(words, messageColour.ReplaceAllString(source[i+1:end-1], ""))
				i = skipBlank(source, end)
			}
			where, english := fmt.Sprintf("%s:%d", script, strings.Count(source[:at[1]], "\n")+1), words[0]
			sentence := englishSentence.MatchString(english)
			switch source[at[2]:at[3]] {
			case "msg", "L", "LOGD", "LOGE", "LOGI", "LOGW", "_fail", "die", "log":
			default: // takes one text, so a sentence has to arrive through L
				if sentence && !copiedCommand.MatchString(english) && !strings.HasPrefix(english, "$(L ") {
					t.Errorf("%s: only in English: %s", where, english)
				}
				continue
			}
			if len(words) < 2 {
				if strings.ContainsFunc(shellVariable.ReplaceAllString(english, ""), unicode.IsLetter) && !copiedCommand.MatchString(english) {
					t.Errorf("%s: only in English: %s", where, english)
				}
				continue
			}
			if chinese := words[1]; strings.Contains(chinese, "$2") || strings.Contains(chinese, "${2-") && !strings.Contains(english, "$2") {
				continue // LOGE and the like, passing on the halves they were given
			}
			pairs++
			if sentence && !strings.ContainsFunc(words[1], isHan) {
				t.Errorf("%s: no Chinese in %q for %q", where, words[1], english)
			}
			if in, out := variablesIn(english), variablesIn(words[1]); !slices.Equal(in, out) {
				t.Errorf("%s: the halves show different values, %v and %v: %s", where, in, out, english)
			}
		}
		if pairs < 30 {
			t.Errorf("%s: read only %d messages, so the search is broken", script, pairs)
		}
	}
}
