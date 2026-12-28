<div align="center">

<h3>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="media/icon-dark.png">
    <img alt="" src="media/icon-light.png" width="98">
  </picture>
  <br>
  Normx
</h3>

**中文** | [English](README.en.md)

Xray 管理面板，基于 3x-ui。功能沿用，界面重新设计。

</div>

<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="media/zh/overview-dark.png">
    <img align="top" alt="概览" src="media/zh/overview-light.png">
  </picture>
</p>

面板分为概览、用户、网络、设置四页，没有弹窗。改动先汇总在页面底部，确认后一次应用。支持浅色与深色、桌面与手机、中文与英文。

## 网络

入站、路由、出站在同一张图上，连线表示流量的走向。输入域名，可以测试命中哪条规则、从哪个出站离开。

<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="media/zh/network-dark.png">
    <img align="top" alt="网络" src="media/zh/network-light.png">
  </picture>
</p>

## 用户

已用流量、到期时间和实时速率在同一张表里，可以筛选、排序和批量编辑。

<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="media/zh/users-dark.png">
    <img align="top" alt="用户" src="media/zh/users-light.png">
  </picture>
</p>

## 安装

```bash
bash <(curl -Ls https://raw.githubusercontent.com/Lruri-sc/normx/main/install.sh)
```

安装包尚未发布，第一个版本发布后这条命令才可用，在此之前请从源码运行。

以 root 运行，适用于 Ubuntu、Debian、CentOS、Fedora、Arch、openSUSE、Alpine 等 Linux 发行版。安装完成后，终端会显示面板地址、用户名和密码，之后用 `x-ui` 命令管理。

从 3x-ui 切换也用这条命令，用户、入站和设置都会保留。适用于 3x-ui v3.13.0 及更早的版本，切换前请备份 `/etc/x-ui/x-ui.db`。

环境变量、PostgreSQL 和命令行的用法与 3x-ui 相同，见 3x-ui 文档。

## 从源码运行

需要 Go 1.27、Node.js 26 和 C 编译器。

```bash
git clone https://github.com/Lruri-sc/normx.git
cd normx
cp .env.example .env
mkdir x-ui
(cd frontend && npm ci && npm run build)
```

下载 [Xray-core](https://github.com/XTLS/Xray-core/releases) 并解压到 `x-ui/`，把其中的 `xray` 改名为 `xray-系统-架构`，例如 `xray-linux-amd64`。然后启动：

```bash
go run .
```

打开 <http://localhost:2053>。首次启动时，终端会显示用户名和密码。

## 与 3x-ui 的关系

Normx 由 3x-ui 修改而来，独立维护，与 3x-ui 官方无关。使用中的问题请提交到[本仓库](https://github.com/Lruri-sc/normx/issues)，不要联系 3x-ui 的作者。

修改始于 2026 年 12 月，起点是 3x-ui 的 `c248b184`（v3.13.0 之后）：

- 界面全部重写，语言保留中文和英文
- 后端仅作配合界面的少量修改，数据库结构不变
- 安装和更新改从本仓库下载
- 移除赞助内容

命令、服务名和目录沿用 `x-ui`。

## 许可

以 [GPL-3.0](LICENSE) 发布，与 3x-ui 相同。原有代码的版权归 3x-ui 及其贡献者所有，修改部分归 Lruri-sc 所有。登录页字体 iA Writer Mono 采用 [SIL OFL 1.1](frontend/src/app/ui/fonts/LICENSE.md)。

仅供个人学习和使用，请遵守当地法律。
