# 在 OpenWrt 上安装 sing-box-easy

适用于 OpenWrt 及其衍生版（ImmortalWrt、LEDE、Lean 等）。OpenWrt 25.12+ 使用 `apk` 和 `.apk`，旧版使用 `opkg` 和 `.ipk`。衍生版以设备实际安装的包管理器为准。

> 本文假设这是一次**全新安装**。如果路由器上已经装了 OpenClash / homeproxy / PassWall 等代理插件，请先读 [0. 与其他代理插件共存](#0-与其他代理插件共存)。

---

## 0. 与其他代理插件共存

sing-box-easy 只负责**管理 sing-box 的配置和进程**，它不会自己创建防火墙规则、不会改 dnsmasq、也不会接管数据面。数据面由你在向导里配置的 sing-box **入站（TUN / tproxy）**决定。

这意味着：**同一时间只能有一个插件接管流量**。OpenClash、homeproxy、PassWall 都会安装自己的 nftables 规则并劫持 DNS，和 sing-box 的 TUN 一起跑必定冲突。

如果你已经装了这些插件：

```sh
# 1. 先只“停用”，不要卸载 —— 这是你的回滚路径
/etc/init.d/openclash stop  && /etc/init.d/openclash disable
/etc/init.d/homeproxy stop  && /etc/init.d/homeproxy disable
/etc/init.d/passwall  stop  && /etc/init.d/passwall  disable

# 2. 确认数据面已经干净
nft list table inet fw4 | grep -ciE "openclash|passwall|homeproxy"   # 期望 0
ip link show utun 2>/dev/null || echo "utun 已移除"

# 3. 确认 dnsmasq 没有被指向已停止的插件
uci show dhcp.@dnsmasq[0] | grep -E "server|noresolv"
#   若指向 127.0.0.1#7874 之类的插件端口，需要改回正常上游，否则整个局域网会没有 DNS：
#   uci -q delete dhcp.@dnsmasq[0].server
#   uci set dhcp.@dnsmasq[0].noresolv='0'
#   uci commit dhcp && /etc/init.d/dnsmasq restart
```

确认 sing-box-easy 工作正常后，再决定是否 `opkg remove`。

> ⚠️ **不要把这些插件生成的 `config.json` 拿来当 sing-box-easy 的初始配置。**
> homeproxy / PassWall 生成的配置里带有大量它们自己的约定（写死的 `/var/run/homeproxy/` 日志路径、`dns_direct` 之类的 DNS 服务器标签、redirect/tproxy 入站、指向插件目录的 `external_ui`）。这些引用在插件被停用后全部失效，会让初始化向导报出很难懂的错误，例如：
>
> ```
> initialize outbound[21]: default domain resolver not found: dns_direct
> ```
>
> 让向导从空白配置开始，然后导入你自己的订阅。旧配置留个备份即可：
>
> ```sh
> cp /etc/sing-box/config.json /root/config.json.bak
> ```

---

## 1. 前置条件

| 项目 | 说明 |
| --- | --- |
| OpenWrt | 21.02 及以上（含 ImmortalWrt 等衍生版） |
| 磁盘空间 | ≥ 60 MB 可用 overlay（程序本身约 41 MB） |
| sing-box 内核 | 需要单独安装，见下 |
| `kmod-tun` | 使用 TUN 入站时必需 |

安装 sing-box 内核与依赖：

```sh
if command -v apk >/dev/null; then
    apk update && apk add sing-box kmod-tun ca-bundle
else
    opkg update && opkg install sing-box kmod-tun ca-bundle
fi
sing-box version
```

> 面板的 API 版本对应 sing-box **1.12.x**。请尽量使用软件源里的版本，不要装 beta——1.13 起 DNS 配置结构有较大变化，可能与面板生成的配置不兼容。

---

## 2. 选择安装包和架构

先查看架构：

```sh
. /etc/openwrt_release && echo "$DISTRIB_ARCH"
```

| `DISTRIB_ARCH` | 下载文件 | 常见设备 |
| --- | --- | --- |
| `x86_64` | `sing-box-easy_<ver>_x86_64.ipk` | 软路由、虚拟机、N100 之类 |
| `aarch64_generic` | `sing-box-easy_<ver>_aarch64_generic.ipk` | 树莓派 4/5、多数 ARM64 路由器 |
| `arm_cortex-a7` | `sing-box-easy_<ver>_arm_cortex-a7.ipk` | 部分 ARMv7 路由器 |

> APK 使用表中相同的架构和文件名，将后缀换成 `.apk`。架构不在表里时，请在 [Releases](https://github.com/SealinGp/sing-box-easy/releases) 页面确认是否有对应包。

---

## 3. 下载、校验并安装

> 若当前是通过代理插件才能访问 GitHub，请**在停用旧插件之前**先把安装包和校验文件下载好。

### OpenWrt 25.12+（apk）

从 [Releases](https://github.com/SealinGp/sing-box-easy/releases) 选择提供 APK 的版本，修改下面的版本号。第三方本地包未由系统软件源签名，只有在确认来源可信且 SHA-256 校验通过后才使用 `--allow-untrusted`。

```sh
cd /tmp || exit 1
VER=1.2.6  # 示例，替换为实际提供 APK 的版本
. /etc/openwrt_release
FILE="sing-box-easy_${VER}_${DISTRIB_ARCH}.apk"
BASE="https://github.com/SealinGp/sing-box-easy/releases/download/v${VER}"
wget -O "$FILE" "$BASE/$FILE" &&
wget -O "$FILE.sha256" "$BASE/$FILE.sha256" &&
sha256sum -c "$FILE.sha256" &&
apk add --allow-untrusted "/tmp/$FILE"
```

### 旧版（opkg）

```sh
cd /tmp
VER=1.2.6        # 改成 Releases 页面的最新版本
ARCH=x86_64      # 改成上一步查到的架构

curl -fLO "https://github.com/SealinGp/sing-box-easy/releases/download/v${VER}/sing-box-easy_${VER}_${ARCH}.ipk"
curl -fL  "https://github.com/SealinGp/sing-box-easy/releases/download/v${VER}/sing-box-easy_${VER}_${ARCH}.ipk.sha256"

# 核对哈希（注意：校验文件里记录的是构建时的路径，直接 sha256sum -c 会失败，请人工比对）
sha256sum "sing-box-easy_${VER}_${ARCH}.ipk"

opkg install "/tmp/sing-box-easy_${VER}_${ARCH}.ipk"
```

安装脚本会自动 `enable` 并 `start` 服务。**注意：这一步只启动面板本身，不会启动 sing-box，也不会改动任何网络配置。**

验证：

```sh
netstat -lntu | grep 8080
logread | grep 'sing-box-easy\[' | tail -5
```

然后浏览器打开 **`http://<路由器IP>:8080`**。

- OpenWrt 上默认**不需要登录**（`server.auth: auto` 判定为可信局域网），界面使用顶栏布局以免和 LuCI 的侧边栏重复。
- LuCI 里也会出现入口：**服务 → sing-box-easy**。若没看到，见 [LuCI 菜单不显示](#luci-菜单不显示)。

---

## 4. 初始化向导：OpenWrt 推荐值

首次打开会进入初始化向导。以下是在 OpenWrt 上的推荐填法。

| 步骤 | 推荐值 | 原因 |
| --- | --- | --- |
| **1 安装 sing-box** | 跳过（已用包管理器装好） | beta 选项在 OpenWrt 上不支持 |
| **2 日志** | 级别 `info`；**输出路径留空** | 留空才会写到 syslog，面板的日志页通过 `logread` 读取。填了文件路径而该文件不存在时，日志页会一直是空的。需要用 DNS 诊断的规则归因时临时改成 `debug` |
| **3 Clash API** | `0.0.0.0:9090`；外部 UI `/etc/sing-box/ui`；缓存 `/etc/sing-box/cache.db` | 端口若已被其他插件占用请换一个（如 `9092`）。缓存要放持久化目录：它保存节点选择和**规则集缓存**，开机时无需联网即可启动 |
| **4 面板 UI** | 保持默认 | 目录不存在时 sing-box 会自行下载 |
| **5 出站** | 粘贴订阅链接 | 会自动记录到「订阅管理」并由定时任务刷新 |
| **6 规则集** | 保持默认 | 默认已走 gh-proxy 镜像，直连 GitHub 在国内通常不可达 |
| **7 DNS** | 国内 `223.5.5.5`；国外走代理的 DoT/DoH | 广告拦截请用规则动作 `predefined` + `NXDOMAIN`，**没有 `block` 类型的 DNS 服务器** |
| **8 入站** | **TUN**，`auto_route` + `strict_route` 开启，地址改成 **`172.16.250.1/30`** | ⚠️ 预设的 `172.19.0.1/30` 会和 Docker 默认网段（`172.17.0.0/16`–`172.28.0.0/16`）冲突。装了 Docker 的软路由必须改 |
| **9 路由** | 第一条规则加 `ip_is_private → direct`；最终出站指向你的节点组 | 没有这条规则时，局域网和 Docker 网段的流量会被送进代理 |

完成后**先不要启动 sing-box**，请继续读下一节。

### 面板会自动完成的三件事

从 v1.2.7 起，**启动 sing-box 时**面板会自动配置好几个 OpenWrt 特有的、sing-box 自己不会碰的东西；**停止时自动还原**：

| 动作 | 原因 |
| --- | --- |
| 为 TUN 网卡创建防火墙区域 `sing-box-easy`（`input/output/forward` 均为 `ACCEPT`，并加上 `lan → sing-box-easy` 转发） | TUN 网卡不属于任何 zone 时，fw4 的 `input` 链会落到 `handle_reject`，把从隧道回来的每个包都用 TCP reset 打掉——路由完全正确，连接却瞬间失败 |
| 把 dnsmasq 的上游指向 sing-box 的 DNS 入站，设置 `noresolv=1` 和 `cachesize=0` | 上游查询与缓存由 sing-box 处理，dnsmasq 继续提供 DHCP 和本地域名解析。若 dnsmasq 启用 DNSSEC 验证，则保留其所需的缓存。 |
| 把 `hosts` 类型 DNS 服务器里指向内网地址的域名，加进 dnsmasq 的 `rebind_domain` 白名单 | dnsmasq 的 DNS 重绑定保护会把**上游返回的一切内网地址丢掉**。上一行生效之后，sing-box 就成了「上游」，于是 `hosts` 里写的内网映射全部被吃掉：客户端拿到的是 `NOERROR` + 零条记录，看起来像 sing-box 规则写错了，其实 sing-box 解析得完全正确，是答案在出门时被扔了 |

几个细节：

- **只在需要时执行**：配置里没有 TUN 入站就不建 zone；没有 `hijack-dns` 规则指向某个入站，就不动 dnsmasq。纯代理端口（mixed）配置完全不受影响。
- **白名单尽量小**：只放行 `hosts` 里**确实指向内网地址**（RFC1918 / ULA / 回环）的域名；指向公网 IP 的条目不受重绑定保护影响，不会被加进去。`rebind_protection` 本来就关着的话，一条都不写。
- **不碰你手工加的白名单**：已经在 `rebind_domain` 里的域名会被跳过、也不会被记成「我们加的」，因此停止时不会被删掉。
- **`masq` 保持关闭**。sing-box 是从 tun 文件描述符读包、再自己发起出站连接，因此对 tun0 做 NAT 只会把源地址改写成 tun 网段地址，**丢掉真实客户端 IP**，让基于源地址的路由规则失效。很多教程会让你设 `masq=1`，在这个架构下是错的。
- **停止时还原**：原来的 dnsmasq 上游、`noresolv` 和缓存大小会被记录下来并原样还原；若原本就没有配置上游，则删除该选项让它回落到 `resolv.conf`。这样「停掉代理」不会顺带把整个局域网的 DNS 也停掉。
- 记录文件为 `/etc/sing-box/.openwrt-net-state.json`，面板自身重启不影响还原。
- 只会删除自己创建的、名为 `sing-box-easy` 的 zone，不会碰你手工建的规则。

如果你在 v1.2.7 之前已经手工建过 zone，请先删掉，避免出现两个功能重复的 zone。

---

## 5. 启动前的检查

sing-box 在**启动时**会拉取所有 `remote` 类型的规则集，任何一个失败都会导致启动失败（`sing-box check` 不会发现这个问题，因为它不联网）：

```
FATAL start service: initialize rule-set[24]: geosite-category-ads-all:
  Get "https://raw.githubusercontent.com/...": i/o timeout
```

这在切换代理插件时特别危险：旧插件已停、新的还没起来，此时没有任何可用代理去下载规则集，结果就是**整个局域网既没有代理也没有网**。

两个稳妥做法，二选一：

**A. 规则集全部改成本地文件（最稳）**

```sh
mkdir -p /etc/sing-box/rule-sets
# 趁网络还通的时候，把每个规则集下载下来
curl -fL -o /etc/sing-box/rule-sets/geosite-cn.srs \
  "https://gh-proxy.com/https://raw.githubusercontent.com/SagerNet/sing-geosite/rule-set/geosite-cn.srs"
# …其余同理
```

然后在面板的「路由 → 规则集」里把类型改成 `local`、路径指向上面的文件。这样启动完全不依赖网络。

**B. 保持 `remote`，但确保下载可达**

- URL 统一加 `https://gh-proxy.com/` 前缀；
- `download_detour` 设为**直连**出站，而不是某个可能不通的节点；
- 开启 `cache_file`，首次成功后会缓存，后续启动不再依赖网络。

确认无误后再启动：

```sh
sing-box check -c /etc/sing-box/config.json && echo OK
```

然后在面板上点「启动」，或：

```sh
/etc/init.d/sing-box start
logread | grep 'sing-box\[' | tail -20
```

---

## 6. 文件路径与端口

### 路径一览

| 内容 | 路径 |
| --- | --- |
| **面板配置（端口、认证、日志级别）** | `/etc/sing-box-easy/app.yml` |
| 配置示例 | `/etc/sing-box-easy/app.yml.example` |
| 面板程序 | `/usr/bin/sing-box-easy` |
| 面板服务脚本 | `/etc/init.d/sing-box-easy` |
| LuCI 菜单端口配置 | `/etc/config/sing-box-easy` |
| **sing-box 配置** | `/etc/sing-box/config.json` |
| 面板数据库（订阅、设置、版本历史） | `/etc/sing-box/sing-box-easy.db` |
| sing-box 缓存 | `/etc/sing-box/cache.db` |
| Clash 面板静态文件 | `/etc/sing-box/ui/` |

`app.yml` 和 `/etc/config/sing-box-easy` 都是 opkg 的 **conffiles**，升级时不会被覆盖。

### 默认端口

**`8080`**，定义在 `/etc/sing-box-easy/app.yml`：

```yaml
server:
  port: "8080"
```

### 修改端口

```sh
# 1. 改面板配置
vi /etc/sing-box-easy/app.yml          # 把 server.port 改成新端口，例如 "8081"

# 2. 同步 LuCI 菜单的跳转端口
uci set sing-box-easy.main.port='8081'
uci commit sing-box-easy

# 3. 重启面板
/etc/init.d/sing-box-easy restart

# 4. 确认
netstat -lntu | grep 8081
```

> 也可以用环境变量 `HTTP_PORT` 临时覆盖，但通过 procd 启动时不方便传递，改配置文件更可靠。

---

## 7. 常用命令

```sh
# 面板（sing-box-easy 本身）
/etc/init.d/sing-box-easy start | stop | restart | enable | disable
logread | grep 'sing-box-easy\['

# 代理内核（sing-box）—— 也可以在面板上操作
/etc/init.d/sing-box start | stop | restart
logread | grep 'sing-box\['

# 配置校验
sing-box check -c /etc/sing-box/config.json
```

> `/etc/init.d/sing-box` 是 UCI 驱动的：它会读 `/etc/config/sing-box`，当 `enabled` 为 `0` 时**直接返回成功但什么都不做**。若面板提示启动成功而服务并未运行，先检查：
>
> ```sh
> uci get sing-box.main.enabled     # 应为 1
> uci get sing-box.main.conffile    # 应为 /etc/sing-box/config.json
> ```

---

## 8. 升级

**APK** 在「设置 → 应用更新」下载匹配架构的安装包。校验成功后，通过 SSH 执行面板给出的命令。也可重复第 3 节的 APK 安装流程。升级时会保留修改过的配置，请检查同目录的 `.apk-new` 文件。

**IPK** 安装的实例文件归 opkg 管理，面板不会像 tarball 安装那样直接替换二进制（那会让 opkg 的文件记录错乱），而是通过 opkg 升级：

**自动（推荐）**：在「设置 → 应用更新」点「更新到 vX」。面板会下载并校验对应架构的 ipk，自动执行 `opkg install`，随后面板重启、页面自动刷新。期间页面会失联几秒，**sing-box 本身不受影响**。

**手动**：点「仅下载」，面板只下载并校验 ipk，然后给出命令让你自己执行：

```sh
opkg install /tmp/sing-box-easy_<新版本>_<架构>.ipk
```

自动安装的几点说明：

- ipk 的 `prerm` 会先停掉 sing-box-easy 本身，所以安装不是由面板进程直接执行的，而是交给一个独立的辅助脚本（脱离面板的会话和 procd 的 cgroup），面板被停掉后它继续跑完。
- 只安装**校验通过**的包。发布里没有校验文件的旧版本只能走手动。
- 安装失败时脚本会保证面板重新启用并启动（必要时恢复原二进制），「应用更新」里会显示 opkg 的输出。
- 安装日志在 `/tmp/sbe-package-install.log`，结果在 `/tmp/sbe-package-install.state`（`/tmp` 是内存盘，重启后清空）。
- 如果辅助脚本本身被意外终止、面板没有回来，SSH 登录后执行上面的手动命令，或 `/etc/init.d/sing-box-easy enable && /etc/init.d/sing-box-easy start`。

---

## 9. 卸载

```sh
/etc/init.d/sing-box-easy stop
if command -v apk >/dev/null; then apk del sing-box-easy; else opkg remove sing-box-easy; fi

# 配置和数据不会被自动删除，需要时手动清理：
rm -rf /etc/sing-box-easy
rm -f  /etc/sing-box/sing-box-easy.db
```

---

## 10. 故障排查

| 现象 | 排查方向 |
| --- | --- |
| 装完访问不了 8080 | `netstat -lntu \| grep 8080`；`logread \| grep 'sing-box-easy\['` |
| 安装时报 `file_sha256sum_alloc: Failed to open file .../app.yml` | 1.2.5 及更早版本的已知问题，不影响安装，升级后消失 |
| 面板显示已启动、但服务没起来 | 看第 7 节的 UCI `enabled` 说明 |
| 日志页面空白 | `log.output` 应留空，让日志进 syslog |
| sing-box 启动即 FATAL | 多为规则集下载失败，见第 5 节 |
| 局域网能上网但代理不生效 | 检查 TUN 是否起来（`ip link show tun0`）、`auto_route` 是否开启 |
| 连接瞬间失败（`Failed to connect ... after 0 ms`） | TUN 网卡没有防火墙区域。v1.2.7 起会自动创建；更早的版本需手工添加，见上文 |
| 停掉 sing-box 后整个局域网没有 DNS | dnsmasq 仍指向已关闭的 DNS 端口。v1.2.7 起停止时会自动还原 |
| 内网域名解析为空（`dig` 返回 `NOERROR` / `ANSWER: 0`，但直接查 sing-box 的 DNS 端口是对的） | dnsmasq 的 DNS 重绑定保护把内网地址过滤掉了。重启一次 sing-box 让面板写入白名单；手工修复：`uci add_list dhcp.@dnsmasq[0].rebind_domain='<域名>'; uci commit dhcp; /etc/init.d/dnsmasq restart` |
| 局域网互访异常 / Docker 容器访问不了 | 缺少 `ip_is_private → direct` 路由规则，或 TUN 网段和 Docker 冲突 |
| LuCI 里没有菜单入口 | 见下方「LuCI 菜单不显示」 |

### LuCI 菜单不显示

菜单项声明了 `depends.acl`，而 LuCI **会把「ACL 未满足」这个判断缓存下来**。如果 rpcd 还没加载我们的 `acl.d` 文件，LuCI 重建菜单时就会直接跳过这一项，并且这个结果会一直保留到缓存再次被清除为止。

顺序很重要：**先重载 rpcd，再清缓存**。

```sh
/etc/init.d/rpcd reload
rm -f /tmp/luci-indexcache* /tmp/luci-modulecache/*
```

然后在浏览器里强制刷新（Ctrl+Shift+R），或退出重新登录 LuCI —— 菜单树在客户端也有一份缓存。

验证是否已经注册成功：

```sh
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1/luci-static/resources/view/sing-box-easy/panel.js   # 期望 200
grep -o "admin/services/sing-box-easy" /tmp/luci-indexcache*.json                                              # 有输出即已注册
```

> v1.2.6 的 postinst 只清了缓存、没有重载 rpcd，因此**从 v1.2.6 升级上来的实例需要手动执行一次上面的命令**。v1.2.7 起已修复。

---

相关文档：[Debian / Ubuntu 安装](debian_install.md) · [返回 README](README.md)
