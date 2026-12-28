<div align="center">

<h3>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="media/icon-dark.png">
    <img alt="" src="media/icon-light.png" width="98">
  </picture>
  <br>
  Normx
</h3>

[中文](README.md) | **English**

A control panel for Xray, based on 3x-ui. The same features, with a redesigned interface.

</div>

<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="media/en/overview-dark.png">
    <img align="top" alt="Overview" src="media/en/overview-light.png">
  </picture>
</p>

Four pages: Overview, Users, Network and Settings. No pop-ups. Changes collect at the bottom of the page and are applied together. It works in light and dark, on desktop and phone, in Chinese and English.

## Network

Inbounds, routing and outbounds share one diagram, and the lines show where traffic goes. Enter a domain to see which rule it matches and which outbound it leaves through.

<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="media/en/network-dark.png">
    <img align="top" alt="Network" src="media/en/network-light.png">
  </picture>
</p>

## Users

Data used, expiry and live speed are in one table. Filter it, sort it, or edit many users at once.

<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="media/en/users-dark.png">
    <img align="top" alt="Users" src="media/en/users-light.png">
  </picture>
</p>

## Install

```bash
bash <(curl -Ls https://raw.githubusercontent.com/Lruri-sc/normx/main/install.sh)
```

No release has been published yet, so this command will only work after the first one. Until then, run Normx from source.

Run it as root on Ubuntu, Debian, CentOS, Fedora, Arch, openSUSE, Alpine or another common Linux distribution. When it finishes, the terminal shows the panel address, username and password. After that, manage the panel with the `x-ui` command.

To switch from 3x-ui, run the same command. Users, inbounds and settings are kept. This works from 3x-ui v3.13.0 and earlier. Back up `/etc/x-ui/x-ui.db` first.

Environment variables, PostgreSQL and the command line work as they do in 3x-ui. See the 3x-ui documentation.

## Run from source

You need Go 1.27, Node.js 26 and a C compiler.

```bash
git clone https://github.com/Lruri-sc/normx.git
cd normx
cp .env.example .env
mkdir x-ui
(cd frontend && npm ci && npm run build)
```

Download [Xray-core](https://github.com/XTLS/Xray-core/releases) and unpack it into `x-ui/`. Rename the `xray` file to `xray-<os>-<arch>`, for example `xray-linux-amd64`. Then start the panel:

```bash
go run .
```

Open <http://localhost:2053>. On the first start, the terminal shows the username and password.

## Relationship to 3x-ui

Normx is a modified version of 3x-ui. It is maintained independently and is not affiliated with the 3x-ui project. Please report problems [here](https://github.com/Lruri-sc/normx/issues), not to the authors of 3x-ui.

The changes began in December 2026, starting from 3x-ui `c248b184`, which is later than v3.13.0:

- The interface is rewritten, in Chinese and English only
- The backend has a few small changes to support it, and the database structure is the same
- Installs and updates come from this repository
- Sponsor content is removed

The command, service and folders are still called `x-ui`.

## License

[GPL-3.0](LICENSE), the same as 3x-ui. The original code is copyright 3x-ui and its contributors, and the changes are copyright Lruri-sc. The sign-in page uses the iA Writer Mono font under the [SIL OFL 1.1](frontend/src/app/ui/fonts/LICENSE.md).

For personal use only. Follow the laws where you live.
