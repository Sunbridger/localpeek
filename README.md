# LocalPeek

[![CI](https://github.com/Sunbridger/localpeek/actions/workflows/ci.yml/badge.svg)](https://github.com/Sunbridger/localpeek/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

> 官网：https://sunbridger.github.io/localpeek/ ·
> [下载 macOS 版](https://github.com/Sunbridger/localpeek/releases/latest)

LocalPeek 是一个面向本机开发的 macOS 桌面工具：发现并只读浏览本地 MySQL / Redis / SQLite，
识别正在运行的 Web 开发服务与 Docker 容器，查看进程、实时日志并执行常用启停操作。
Electron + React + TypeScript + Ant Design。

> LocalPeek is a macOS desktop companion for local development. It discovers local MySQL, Redis,
> SQLite and Docker, browses data read-only, inspects dev servers, tails logs and manages containers
> in one place.

## 安装

当前发布 macOS arm64（Apple Silicon）未签名构建：

1. 从 [Releases](https://github.com/Sunbridger/localpeek/releases) 下载 dmg，或本地构建：
   ```bash
   npm install
   npm run dist
   ```
2. 产物在 `release/LocalPeek-<version>-arm64.dmg`。
3. 未签名应用首次打开需右键 → 打开（或「系统设置 → 隐私与安全性」中允许）。
4. Intel Mac 需自行调整 `electron-builder.yml` 与 `electronDist` 后构建；本轮不提供 x64 产物。

## 功能

### 发现与连接

- 自动扫描常见数据库端口与区间，叠加 `docker ps` / `docker inspect` 识别容器、端口映射与容器内密码；
  用 `lsof` 区分本机进程 / SSH 端口转发 / Docker
- 手动添加任意 host 的 MySQL / Redis 连接，可测试连接
- Web 应用：HTTP 探测本机开发服务，展示项目、端口、角色、页面标题、进程与 PID
- 后台每 4 秒轻量检测 Web 端口变化；服务停止时发送系统通知，点击通知可跳回对应端口
- 项目头展示 git 分支（`*` 表示有未提交改动）、框架徽标，支持在终端打开项目目录与复制访问地址
- 离线端口可单条删除历史记录；在线端口需先关闭服务
- 在线端口显示 CPU / 内存占用与运行时长；启动失败时指出占用端口的进程
- `⌘K` 命令面板搜索项目、端口、数据库或操作；`⌘⇧L` 在任意应用前唤起窗口与命令面板

![本机概览](docs/assets/home.png)

### MySQL

- 端口 → 库 → 表树；分页、总行数、WHERE、关键词搜索、列排序、字段与索引
- 按表记忆排序、分页、筛选与「数据 / 结构」页签，切表或重启后恢复
- 长字段点击在底部面板查看完整内容，支持字符串 / JSON 视图、逐层折叠与复制
- 当前页可导出 CSV / JSON、复制为 TSV，或复制生成的 SQL
- 数据库页提供只读 SQL 查询：仅允许单条 SELECT / WITH，最多返回 1000 行，本地保留最近 15 条历史

![MySQL 数据浏览与 JSON 详情](docs/assets/mysql.png)

### SQLite

- 「新建 → 打开 SQLite 文件」选择本地 `.db / .sqlite / .sqlite3`，只读浏览表与视图
- 支持分页、WHERE、关键词搜索、列排序、结构与索引、只读 SQL 查询、CSV / JSON 导出
- 查询在独立 Worker 线程执行，超时自动终止；不会写入或复制数据库文件
- 设置 → 扫描范围可配置 SQLite 搜索目录、深度、大小与忽略目录；扫描结果先预览、勾选后再添加

### Redis

- db 切换（数量可配置）、SCAN 过滤与翻页、Key / Value / 类型 / TTL / 内存列表
- 按类型筛选，按内存 / TTL / Key 排序已加载的 key
- Value 列展示 string 预览（长值 / JSON 点击查看详情），集合显示数量摘要
- hash / list / set / zset / stream 以表格展开，支持字符串 / JSON 视图

![Redis Value 预览与 JSON 详情](docs/assets/redis.png)

### Web 应用与项目识别

- 项目名优先从进程工作目录向上识别 git 仓库 / package.json 等项目根；
  monorepo 内多个服务归到同一项目；识别不到时显示「未识别项目」
- 点项目名旁的铅笔可重命名或合并项目，覆盖保存在本机；离线历史也会跟着更新
- 多进程监听同一端口时聚合展示；按项目分组的端口列表，无合并单元格与横向滚动
- 支持打开、关闭、按历史命令重启

![Web 应用列表](docs/assets/web-table.png)

![重命名或合并项目](docs/assets/project-edit.png)

### Docker

- 侧栏按 Compose 项目聚合容器，显示运行状态、镜像与端口映射
- 容器支持启动 / 停止 / 重启（停止与重启需确认）、跟随最近日志、复制等价 `docker` 命令
- 仅管理本机已有容器，不涉及镜像构建、Compose 编辑或 prune

### 实时日志

- 点击「进程」在底部打开日志区，最多并排 4 个面板，可拖动分隔条与最小宽度
- 关键词过滤与高亮、暂停/继续跟随、ANSI 颜色、复制当前显示内容、导出 .log
- 长行随面板宽度换行；终端启动的进程可一键重启并捕获输出

![Web 应用与实时日志](docs/assets/web-logs.png)

### 菜单栏与窗口状态

LocalPeek 常驻 macOS 顶部菜单栏：

- 菜单栏图标里可以直接查看在线 / 离线数量
- 快速显示 / 隐藏主窗口、重新扫描、打开在线服务、进入设置或退出
- 点击窗口红叉只隐藏窗口，当前页面、筛选和日志面板保持原样；按 `⌘Q` 才真正退出

### 更新

- 设置 → 版本与更新 → 检查更新；打开设置时也会自动检查一次
- 发现新版本后从 GitHub Releases 下载 dmg，退出应用、替换当前应用包并自动重启
- 仅当应用位于可写的本地目录（如 `/Applications`）且为打包版本时自动安装；
  开发模式或只读位置会打开 dmg，由你手动完成

### 界面与只读

- 设置采用左侧分类、右侧内容：外观、扫描范围、版本与更新、Web 历史、本地数据分开管理；
  扫描主机、端口区间、Redis 库数与历史条数可直接在界面修改并立即重扫
- 可拖动布局、跟随系统 / 浅色 / 深色主题、重新扫描不打断当前页面
- 只读：MySQL / SQLite 只生成单条 SELECT；例外是用户确认后的「关闭端口 / 启动服务」

## 配置

扫描范围、Redis db 数量、历史条数等推荐在「设置 → 扫描范围」中修改，保存后立即生效；
也可以直接编辑配置文件的 `settings` 字段（下次启动生效）。macOS 下默认位置：

```
~/Library/Application Support/LocalPeek/localpeek-config.json
```

实际路径可在应用「设置 → 本地数据」查看。旧版 `localdb-config.json` 会在首次启动时自动迁移。

```jsonc
{
  "version": 2,
  "settings": {
    "scanHost": "127.0.0.1",
    "dbPorts": [3306, 3307, 3308, 6379, 6380, 6479],
    "dbPortRanges": [[3300, 3400], [6300, 6400]],
    "webPortRanges": [[1234, 1240], [3000, 3100], [4000, 4100], [4173, 4180], [4200, 4300], [4321, 4330], [5000, 5100], [5170, 5200], [5500, 5510], [6000, 6100], [7000, 7100], [8000, 8100], [8880, 8900], [9000, 9100], [9200, 9300]],
    "redisDbs": 16,
    "webHistoryLimit": 50,
    "sqliteDiscovery": {
      "enabled": false,
      "roots": [],
      "maxDepth": 3,
      "maxFileSizeMb": 1024,
      "ignoreDirs": [],
      "runOnStartup": false,
      "runOnRescan": false
    }
  }
}
```

- 数组字段整体替换默认值；非法值回退默认。
- 项目名按 git 仓库 / 包根自动识别；识别不到时显示「未识别项目」，在项目头手动命名或合并，
  覆盖保存在 `projectOverrides` 中。
- `redisDbs` 为 Redis 逻辑库数量（1–64），`webHistoryLimit` 为离线端口历史条数（1–500）。
- 自动扫描主机、端口与区间只在主进程使用；手动连接始终可指定任意 host。


## 安全说明

- 数据库凭据优先使用系统钥匙串（Electron `safeStorage`）加密后写入权限 0600 的配置文件；
  系统加密不可用时才退回明文。旧配置会在下次保存时自动加密。
- 更新包只从本仓库的 GitHub Releases 下载并校验下载地址前缀；应用未签名、未公证，
  自动替换安装依赖本机写权限，不经过 Apple 的更新签名校验。
- 「关闭端口 / 启动服务 / 重启并捕获输出」会在确认后执行本机 shell 命令并发送信号；
  仅对可信的本机进程使用。
- Docker 启停操作通过本机 `docker` CLI 执行，停止与重启需要二次确认；日志跟随会在关闭面板时退出。
- SQLite 文件以只读模式打开，不写入、不复制；只读 SQL 仅允许单条 SELECT / WITH，且禁止 PRAGMA / ATTACH。
- 日志读取只针对当前用户进程 fd 指向的普通文件。
- 详见 [SECURITY.md](SECURITY.md)。

## 开发

要求：macOS、Node.js >= 20.19、npm。

```bash
npm install
npm run dev        # 开发模式（打开窗口）
npm test           # 单元测试
npm run typecheck  # 主进程 + 渲染层类型检查
npm run build      # 构建到 out/
npm run dist       # 打包 arm64 未签名 dmg 到 release/
```

开发自检（无窗口）：

```bash
LOCALPEEK_SMOKE=1 ./node_modules/.bin/electron out/main/index.js
LOCALPEEK_CAPTURE=/tmp/shot.png LOCALPEEK_CAPTURE_TARGET=redis-value \
  ./node_modules/.bin/electron out/main/index.js
```

截图目标依赖本机夹具，可用环境变量覆盖，例如
`LOCALPEEK_CAPTURE_MYSQL_INSTANCE`、`LOCALPEEK_CAPTURE_MYSQL_DATABASE`、
`LOCALPEEK_CAPTURE_MYSQL_TABLE`、`LOCALPEEK_CAPTURE_REDIS_INSTANCE`。
旧变量名 `LOCALDB_*` 仍兼容一版。

网络受限时可先执行：

```bash
ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ node node_modules/electron/install.js
```

打包如需镜像：`ELECTRON_BUILDER_BINARIES_MIRROR=... npm run dist`。

## 已知限制

- 当前仅支持 macOS arm64；Linux / Windows 尚未实现。
- Docker / SSH 转发进程、非当前用户进程只展示，不可关闭；其日志也不可读取。
- 终端里直接启动的进程输出只存在 pty 中，LocalPeek 无法事后读取；可由应用重启以捕获输出。
- 日志只推送以换行结尾的完整行；单行超过 4000 字符会截断，最多保留最后 200 行。
- 单次运行期间端口日志文件不轮转，每次启动截断；长时间高频输出会让文件持续增长。
- Redis 单集合最多 1000 条、string 最多 256 KB；MySQL / SQLite 总行数来自 `COUNT(*)`，超大表可能较慢。
- SQLite 查询在 Worker 中同步执行，超过 25 秒会终止并重建 Worker；自动发现只遍历设置中配置的目录。
- 应用未签名、未公证；dmg 体积主要来自 Electron 运行时。

## 贡献

欢迎提交 Issue / PR，见 [CONTRIBUTING.md](CONTRIBUTING.md)。安全问题请按
[SECURITY.md](SECURITY.md) 私密报告。

## 许可证

[MIT](LICENSE) © 2026 Sunbridger
