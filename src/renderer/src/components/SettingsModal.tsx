import { useEffect, useState, type ReactNode } from 'react'
import {
  App,
  Button,
  Checkbox,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Progress,
  Segmented
} from 'antd'
import {
  BgColorsOutlined,
  CopyOutlined,
  DatabaseOutlined,
  DeleteOutlined,
  FolderAddOutlined,
  HistoryOutlined,
  ScanOutlined,
  SearchOutlined,
  SyncOutlined
} from '@ant-design/icons'
import type { AppSettings, PortRange } from '../../../shared/settings'
import type {
  AppPaths,
  SqliteScanResult,
  ThemeMode,
  WebAppInfo
} from '../../../shared/types'
import type {
  UpdateCheckResult,
  UpdateDownloadResult,
  UpdateProgress
} from '../../../shared/update'
import { api } from '../api'
import { cleanError, copyText } from '../utils'

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(0, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function plainReleaseNotes(markdown: string): string {
  return markdown
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[(.+?)\]\((.+?)\)/g, '$1')
    .trim()
}

type SettingsSection = 'appearance' | 'scan' | 'update' | 'history' | 'data'

function formatRanges(ranges: ReadonlyArray<PortRange>): string {
  return ranges.map(([start, end]) => `${start}-${end}`).join(', ')
}

function parsePortList(text: string): number[] | null {
  const parts = text.split(/[\s,，]+/).filter(Boolean)
  const ports = parts.map(Number)
  if (
    ports.length === 0 ||
    ports.some((port) => !Number.isInteger(port) || port < 1 || port > 65535)
  ) {
    return null
  }
  return [...new Set(ports)]
}

function parseRanges(text: string): PortRange[] | null {
  const parts = text.split(/[\s,，]+/).filter(Boolean)
  const ranges: PortRange[] = []
  for (const part of parts) {
    const match = /^(\d+)-(\d+)$/.exec(part)
    if (!match) return null
    const start = Number(match[1])
    const end = Number(match[2])
    if (!(start >= 1 && end <= 65535 && start <= end)) return null
    ranges.push([start, end])
  }
  return ranges.length > 0 ? ranges : null
}

interface SettingsModalProps {
  open: boolean
  themeMode: ThemeMode
  onThemeModeChange: (mode: ThemeMode) => void
  onClose: () => void
  onWebAppsUpdated: (apps: WebAppInfo[]) => void
  onScan: () => Promise<void>
}

export default function SettingsModal({
  open,
  themeMode,
  onThemeModeChange,
  onClose,
  onWebAppsUpdated,
  onScan
}: SettingsModalProps) {
  const { message, modal } = App.useApp()
  const [paths, setPaths] = useState<AppPaths | null>(null)
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [update, setUpdate] = useState<UpdateCheckResult | null>(null)
  const [updateError, setUpdateError] = useState<string | null>(null)
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const [checkedUpdate, setCheckedUpdate] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [downloaded, setDownloaded] = useState<UpdateDownloadResult | null>(null)
  const [progress, setProgress] = useState<UpdateProgress | null>(null)
  const [installing, setInstalling] = useState(false)
  const [section, setSection] = useState<SettingsSection>('appearance')
  const [scanHost, setScanHost] = useState('')
  const [dbPortsText, setDbPortsText] = useState('')
  const [dbRangesText, setDbRangesText] = useState('')
  const [webRangesText, setWebRangesText] = useState('')
  const [redisDbs, setRedisDbs] = useState(16)
  const [webHistoryLimit, setWebHistoryLimit] = useState(50)
  const [savingScan, setSavingScan] = useState(false)
  const [sqliteRoots, setSqliteRoots] = useState<string[]>([])
  const [sqliteDepth, setSqliteDepth] = useState(3)
  const [sqliteMaxMb, setSqliteMaxMb] = useState(1024)
  const [sqliteIgnore, setSqliteIgnore] = useState('')
  const [scanningSqlite, setScanningSqlite] = useState(false)
  const [scanResult, setScanResult] = useState<SqliteScanResult | null>(null)
  const [selectedSqlite, setSelectedSqlite] = useState<string[]>([])
  const [addingSqlite, setAddingSqlite] = useState(false)

  const checkUpdate = async (manual: boolean): Promise<void> => {
    setCheckingUpdate(true)
    if (manual) setUpdateError(null)
    try {
      const result = await api.updates.check()
      setUpdate(result)
      setCheckedUpdate(true)
      setDownloaded((previous) =>
        previous && previous.version === result.latestVersion ? previous : null
      )
      if (manual && !result.hasUpdate) message.success('当前已是最新版本')
    } catch (error) {
      if (manual) setUpdateError(cleanError(error))
    } finally {
      setCheckingUpdate(false)
    }
  }

  useEffect(() => {
    if (!open) return
    setCheckedUpdate(false)
    setUpdateError(null)
    Promise.all([api.paths(), api.settings()])
      .then(([nextPaths, nextSettings]) => {
        setPaths(nextPaths)
        setSettings(nextSettings)
        setScanHost(nextSettings.scanHost)
        setDbPortsText(nextSettings.dbPorts.join(', '))
        setDbRangesText(formatRanges(nextSettings.dbPortRanges))
        setWebRangesText(formatRanges(nextSettings.webPortRanges))
        setRedisDbs(nextSettings.redisDbs)
        setWebHistoryLimit(nextSettings.webHistoryLimit)
        setSqliteRoots(nextSettings.sqliteDiscovery.roots)
        setSqliteDepth(nextSettings.sqliteDiscovery.maxDepth)
        setSqliteMaxMb(nextSettings.sqliteDiscovery.maxFileSizeMb)
        setSqliteIgnore(nextSettings.sqliteDiscovery.ignoreDirs.join(', '))
      })
      .catch(() => {})
    void checkUpdate(false)
    return api.updates.onProgress((next) => setProgress(next))
  }, [open])

  const install = async (): Promise<void> => {
    setInstalling(true)
    try {
      await api.updates.install()
    } catch (error) {
      setInstalling(false)
      message.error(cleanError(error))
    }
  }

  const downloadUpdate = async (): Promise<void> => {
    setDownloading(true)
    setProgress({ phase: 'downloading', received: 0, total: update?.asset?.size ?? null })
    try {
      const result = await api.updates.download()
      setDownloaded(result)
      if (result.canAutoInstall) {
        modal.confirm({
          title: `v${result.version} 已下载`,
          content: '应用会退出，替换为新版本后自动重启。现在安装吗？',
          okText: '立即安装',
          cancelText: '稍后',
          onOk: () => install()
        })
      } else {
        message.success('安装包已打开，请将 LocalPeek 拖入 Applications 完成更新')
      }
    } catch (error) {
      message.error(cleanError(error))
    } finally {
      setDownloading(false)
      setProgress(null)
    }
  }

  const clearHistory = async (): Promise<void> => {
    try {
      const apps = await api.web.clearHistory()
      onWebAppsUpdated(apps)
      message.success('已清除 Web 端口历史')
    } catch (error) {
      message.error(cleanError(error))
    }
  }

  const sqliteSettings = () => ({
    enabled: settings?.sqliteDiscovery.enabled ?? false,
    roots: sqliteRoots,
    maxDepth: sqliteDepth,
    maxFileSizeMb: sqliteMaxMb,
    ignoreDirs: sqliteIgnore.split(/[,，\s]+/).filter(Boolean),
    runOnStartup: settings?.sqliteDiscovery.runOnStartup ?? false,
    runOnRescan: settings?.sqliteDiscovery.runOnRescan ?? false
  })

  const pickSqliteRoot = async (): Promise<void> => {
    try {
      const dir = await api.sqlite.pickDirectory()
      if (!dir) return
      setSqliteRoots((previous) =>
        previous.includes(dir) ? previous : [...previous, dir]
      )
    } catch (error) {
      message.error(cleanError(error))
    }
  }

  const scanSqlite = async (): Promise<void> => {
    if (sqliteRoots.length === 0) {
      message.error('请先添加至少一个扫描目录')
      return
    }
    setScanningSqlite(true)
    try {
      const next = await api.updateSettings({ sqliteDiscovery: sqliteSettings() })
      setSettings(next)
      const result = await api.sqlite.discover()
      setScanResult(result)
      setSelectedSqlite(result.files.map((file) => file.path))
    } catch (error) {
      message.error(cleanError(error))
    } finally {
      setScanningSqlite(false)
    }
  }

  const addSelectedSqlite = async (): Promise<void> => {
    if (selectedSqlite.length === 0) {
      message.error('请选择要添加的文件')
      return
    }
    setAddingSqlite(true)
    try {
      const added = await api.sqlite.addMany(selectedSqlite)
      message.success(`已添加 ${added.length} 个 SQLite 文件`)
      setScanResult(null)
      await onScan()
    } catch (error) {
      message.error(cleanError(error))
    } finally {
      setAddingSqlite(false)
    }
  }

  const saveScan = async (): Promise<void> => {
    const host = scanHost.trim()
    const dbPorts = parsePortList(dbPortsText)
    const dbPortRanges = parseRanges(dbRangesText)
    const webPortRanges = parseRanges(webRangesText)
    if (!host || /\s/.test(host)) {
      message.error('扫描主机不能为空，且不能包含空格')
      return
    }
    if (!dbPorts) {
      message.error('数据库端口格式不正确，例如 3306, 6379')
      return
    }
    if (!dbPortRanges || !webPortRanges) {
      message.error('端口区间格式不正确，例如 3300-3400, 6300-6400')
      return
    }
    setSavingScan(true)
    try {
      const next = await api.updateSettings({
        scanHost: host,
        dbPorts,
        dbPortRanges,
        webPortRanges,
        redisDbs,
        webHistoryLimit,
        sqliteDiscovery: sqliteSettings()
      })
      setSettings(next)
      let addedCount = 0
      if (next.sqliteDiscovery.roots.length > 0) {
        try {
          const found = await api.sqlite.discover()
          if (found.files.length > 0) {
            const added = await api.sqlite.addMany(found.files.map((file) => file.path))
            addedCount = added.length
          }
        } catch (error) {
          message.warning(`SQLite 扫描失败：${cleanError(error)}`)
        }
      }
      message.success(
        addedCount > 0 ? `扫描设置已保存，已加入 ${addedCount} 个 SQLite 文件` : '扫描设置已保存'
      )
      await onScan()
    } catch (error) {
      message.error(cleanError(error))
    } finally {
      setSavingScan(false)
    }
  }

  const copyPath = async (text: string): Promise<void> => {
    if (!text) return
    try {
      await copyText(text)
      message.success('已复制路径')
    } catch (error) {
      message.error(cleanError(error))
    }
  }

  const navItem = (
    key: SettingsSection,
    label: string,
    icon: ReactNode
  ): ReactNode => (
    <button
      type="button"
      className={`settings-nav-item${section === key ? ' active' : ''}`}
      onClick={() => setSection(key)}
      aria-current={section === key ? 'page' : undefined}
    >
      {icon}
      <span>{label}</span>
      {key === 'update' && update?.hasUpdate ? <span className="settings-nav-dot" /> : null}
    </button>
  )

  return (
    <Modal
      open={open}
      title="设置"
      footer={null}
      width={760}
      centered
      className="settings-modal"
      styles={{ body: { padding: 0, overflow: 'hidden' } }}
      onCancel={onClose}
    >
      <div className="settings-shell">
        <nav className="settings-nav" aria-label="设置分类">
          {navItem('appearance', '外观', <BgColorsOutlined />)}
          {navItem('scan', '扫描范围', <ScanOutlined />)}
          {navItem('update', '版本与更新', <SyncOutlined />)}
          {navItem('history', 'Web 端口历史', <HistoryOutlined />)}
          {navItem('data', '本地数据', <DatabaseOutlined />)}
          <div className="settings-nav-footer">
            <span>LocalPeek</span>
            <span className="mono">v{paths?.version ?? '…'}</span>
          </div>
        </nav>

        <section className="settings-content">
          {section === 'appearance' ? (
            <div className="settings-pane">
              <h2 className="settings-pane-title">外观</h2>
              <p className="settings-pane-sub">选择界面配色。设置保存在本机，重启后保持。</p>
              <div className="settings-section">
                <div className="settings-label">主题</div>
                <Segmented
                  block
                  value={themeMode}
                  onChange={(value) => onThemeModeChange(String(value) as ThemeMode)}
                  options={[
                    { label: '跟随系统', value: 'system' },
                    { label: '浅色', value: 'light' },
                    { label: '深色', value: 'dark' }
                  ]}
                />
                <div className="settings-hint">
                  选择「跟随系统」时会随系统深浅色自动切换；设置保存在本机。
                </div>
              </div>
            </div>
          ) : null}

          {section === 'scan' ? (
            <div className="settings-pane">
              <h2 className="settings-pane-title">扫描范围</h2>
              <p className="settings-pane-sub">
                控制自动发现哪些主机与端口。保存后会立即重新扫描；Web 服务端口每 4 秒轻量检测一次，
                上线下线会自动更新列表。
              </p>
              <div className="settings-section">
                <div className="settings-label">扫描主机</div>
                <Input
                  value={scanHost}
                  onChange={(event) => setScanHost(event.target.value)}
                  placeholder="127.0.0.1"
                  style={{ maxWidth: 360 }}
                />
              </div>
              <div className="settings-section">
                <div className="settings-label">数据库端口</div>
                <Input
                  className="mono"
                  value={dbPortsText}
                  onChange={(event) => setDbPortsText(event.target.value)}
                  placeholder="3306, 6379"
                  style={{ maxWidth: 440 }}
                />
                <div className="settings-hint">用逗号或空格分隔，可同时发现 MySQL 与 Redis。</div>
              </div>
              <div className="settings-section">
                <div className="settings-label">数据库端口区间</div>
                <Input
                  className="mono"
                  value={dbRangesText}
                  onChange={(event) => setDbRangesText(event.target.value)}
                  placeholder="3300-3400, 6300-6400"
                  style={{ maxWidth: 440 }}
                />
              </div>
              <div className="settings-section">
                <div className="settings-label">Web 应用端口区间</div>
                <Input
                  className="mono"
                  value={webRangesText}
                  onChange={(event) => setWebRangesText(event.target.value)}
                  placeholder="3000-3100, 5170-5200, 8000-8100"
                  style={{ maxWidth: 520 }}
                />
                <div className="settings-hint">
                  区间写法为「起始-结束」，多个区间用逗号分隔。改小范围可减少扫描耗时。
                </div>
              </div>

              <div className="settings-section">
                <div className="settings-label">SQLite 扫描目录</div>
                {sqliteRoots.length > 0 ? (
                  <div className="sqlite-root-list">
                    {sqliteRoots.map((root) => (
                      <div className="sqlite-root-row" key={root}>
                        <span className="mono sqlite-root-path" title={root}>
                          {root}
                        </span>
                        <Button
                          size="small"
                          type="text"
                          icon={<DeleteOutlined />}
                          aria-label={`移除 ${root}`}
                          onClick={() =>
                            setSqliteRoots((previous) =>
                              previous.filter((item) => item !== root)
                            )
                          }
                        />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="settings-hint">还没有扫描目录；添加后才会遍历。</div>
                )}
                <Button size="small" icon={<FolderAddOutlined />} onClick={() => void pickSqliteRoot()}>
                  添加目录
                </Button>
              </div>

              <div className="settings-section settings-inline">
                <div className="settings-field">
                  <div className="settings-label">子目录深度</div>
                  <InputNumber
                    min={1}
                    max={8}
                    value={sqliteDepth}
                    onChange={(value) => setSqliteDepth(Number(value ?? 3))}
                    style={{ width: 120 }}
                  />
                </div>
                <div className="settings-field">
                  <div className="settings-label">单文件大小上限（MB）</div>
                  <InputNumber
                    min={16}
                    max={8192}
                    value={sqliteMaxMb}
                    onChange={(value) => setSqliteMaxMb(Number(value ?? 1024))}
                    style={{ width: 140 }}
                  />
                </div>
              </div>

              <div className="settings-section">
                <div className="settings-label">额外忽略目录</div>
                <Input
                  className="mono"
                  value={sqliteIgnore}
                  onChange={(event) => setSqliteIgnore(event.target.value)}
                  placeholder="用逗号分隔，例如 vendor, tmp"
                  style={{ maxWidth: 440 }}
                />
                <div className="settings-hint">
                  node_modules、.git、dist、build 等默认已忽略；只遍历上面列出的目录。
                </div>
                <div>
                  <Button
                    size="small"
                    icon={<SearchOutlined />}
                    loading={scanningSqlite}
                    onClick={() => void scanSqlite()}
                  >
                    扫描并预览
                  </Button>
                </div>
              </div>

              <div className="settings-section settings-inline">
                <div className="settings-field">
                  <div className="settings-label">Redis 逻辑库数量</div>
                  <InputNumber
                    min={1}
                    max={64}
                    value={redisDbs}
                    onChange={(value) => setRedisDbs(Number(value ?? 16))}
                    style={{ width: 120 }}
                  />
                </div>
                <div className="settings-field">
                  <div className="settings-label">Web 离线历史保留条数</div>
                  <InputNumber
                    min={1}
                    max={500}
                    value={webHistoryLimit}
                    onChange={(value) => setWebHistoryLimit(Number(value ?? 50))}
                    style={{ width: 120 }}
                  />
                </div>
              </div>
              <div style={{ marginTop: 16 }}>
                <Button type="primary" loading={savingScan} onClick={() => void saveScan()}>
                  保存并重新扫描
                </Button>
              </div>
            </div>
          ) : null}

          {section === 'update' ? (
            <div className="settings-pane">
              <h2 className="settings-pane-title">版本与更新</h2>
              <p className="settings-pane-sub">
                检查 GitHub Releases 上的新版本。更新不会影响本机配置与凭据。
              </p>
              <div className="settings-update-row">
                <span>
                  当前版本 <span className="mono">v{paths?.version ?? '…'}</span>
                </span>
                <Button
                  size="small"
                  icon={<SyncOutlined />}
                  loading={checkingUpdate}
                  onClick={() => void checkUpdate(true)}
                >
                  检查更新
                </Button>
              </div>

              {checkedUpdate && update && !update.hasUpdate && !checkingUpdate ? (
                <div className="settings-hint">当前已是最新版本。</div>
              ) : null}

              {update?.hasUpdate ? (
                <div className="settings-update-card">
                  <div className="settings-update-title">
                    发现新版本 <span className="mono">v{update.latestVersion}</span>
                    {update.publishedAt ? (
                      <span className="settings-update-date">
                        {new Date(update.publishedAt).toLocaleDateString('zh-CN')}
                      </span>
                    ) : null}
                  </div>
                  {update.releaseNotes ? (
                    <div className="settings-update-notes">{plainReleaseNotes(update.releaseNotes)}</div>
                  ) : null}
                  {progress ? (
                    <div className="settings-update-progress">
                      <Progress
                        percent={
                          progress.total
                            ? Math.min(
                                100,
                                Math.round((progress.received / progress.total) * 100)
                              )
                            : 0
                        }
                        size="small"
                        showInfo={false}
                        status="active"
                      />
                      <span>
                        {progress.phase === 'preparing'
                          ? '正在准备安装包…'
                          : `正在下载 ${formatBytes(progress.received)}${
                              progress.total ? ` / ${formatBytes(progress.total)}` : ''
                            }`}
                      </span>
                    </div>
                  ) : null}
                  <div className="settings-update-actions">
                    {downloaded?.canAutoInstall ? (
                      <Button
                        type="primary"
                        size="small"
                        loading={installing}
                        onClick={() => void install()}
                      >
                        重启并安装
                      </Button>
                    ) : (
                      <Button
                        type="primary"
                        size="small"
                        loading={downloading}
                        disabled={!update.asset}
                        onClick={() => void downloadUpdate()}
                      >
                        {downloading ? '下载中…' : '下载并安装'}
                      </Button>
                    )}
                    {downloaded?.canAutoInstall ? (
                      <Button
                        size="small"
                        onClick={() => {
                          void api.updates.openDownloaded().catch((error) => {
                            message.error(cleanError(error))
                          })
                        }}
                      >
                        打开安装包
                      </Button>
                    ) : null}
                    <Button size="small" onClick={() => void api.openExternal(update.releaseUrl)}>
                      发布说明
                    </Button>
                  </div>
                  <div className="settings-hint">
                    更新包来自 GitHub Releases。安装时会退出并替换当前应用，配置与凭据不受影响。
                  </div>
                </div>
              ) : null}

              {updateError ? <div className="settings-hint">{updateError}</div> : null}
              {update?.hasUpdate && !update.asset ? (
                <div className="settings-hint">该版本没有可用的 macOS arm64 安装包。</div>
              ) : null}
            </div>
          ) : null}

          {section === 'history' ? (
            <div className="settings-pane">
              <h2 className="settings-pane-title">Web 端口历史</h2>
              <p className="settings-pane-sub">
                离线端口保留最近记录，用于一键重启；在线端口会在下次扫描时重新记录。
              </p>
              <div className="settings-history-card">
                <div>
                  <div className="settings-label">
                    保留最近 {settings?.webHistoryLimit ?? 50} 条离线记录
                  </div>
                  <div className="settings-hint">
                    清除历史不会影响正在运行的服务，只删除离线的重启记录。
                  </div>
                </div>
                <Popconfirm
                  title="清除所有 Web 端口历史？"
                  description="仅清除离线历史记录，不影响正在运行的服务。"
                  okText="清除"
                  cancelText="取消"
                  okButtonProps={{ danger: true }}
                  onConfirm={clearHistory}
                >
                  <Button danger size="small">
                    清除历史
                  </Button>
                </Popconfirm>
              </div>
            </div>
          ) : null}

          {section === 'data' ? (
            <div className="settings-pane">
              <h2 className="settings-pane-title">本地数据</h2>
              <p className="settings-pane-sub">
                配置、凭据与启动日志都保存在本机。路径可直接复制。
              </p>
              <div className="settings-section">
                <div className="settings-label">文件位置</div>
                <div className="settings-path-row">
                  <span className="settings-path-label">配置文件</span>
                  <span className="settings-path mono">{paths?.configFile ?? '读取中…'}</span>
                  <Button
                    type="text"
                    size="small"
                    icon={<CopyOutlined />}
                    aria-label="复制配置文件路径"
                    disabled={!paths?.configFile}
                    onClick={() => void copyPath(paths?.configFile ?? '')}
                  />
                </div>
                <div className="settings-path-row">
                  <span className="settings-path-label">启动日志</span>
                  <span className="settings-path mono">
                    {paths ? `${paths.logsDir}/web-<端口>.log` : '读取中…'}
                  </span>
                  <Button
                    type="text"
                    size="small"
                    icon={<CopyOutlined />}
                    aria-label="复制启动日志路径"
                    disabled={!paths}
                    onClick={() =>
                      void copyPath(paths ? `${paths.logsDir}/web-<端口>.log` : '')
                    }
                  />
                </div>
                <div className="settings-path-row">
                  <span className="settings-path-label">数据目录</span>
                  <span className="settings-path mono">{paths?.userData ?? '读取中…'}</span>
                  <Button
                    type="text"
                    size="small"
                    icon={<CopyOutlined />}
                    aria-label="复制数据目录路径"
                    disabled={!paths?.userData}
                    onClick={() => void copyPath(paths?.userData ?? '')}
                  />
                </div>
              </div>
              <div className="settings-hint">
                扫描范围与 Redis db 数请在「扫描范围」中修改；配置文件仅用于备份与高级排查。
              </div>
            </div>
          ) : null}
        </section>
      </div>

      <Modal
        open={scanResult !== null}
        title={scanResult ? `找到 ${scanResult.files.length} 个 SQLite 文件` : 'SQLite 扫描结果'}
        width={680}
        onCancel={() => setScanResult(null)}
        footer={[
          <Button key="cancel" onClick={() => setScanResult(null)}>
            取消
          </Button>,
          <Button
            key="add"
            type="primary"
            loading={addingSqlite}
            disabled={selectedSqlite.length === 0}
            onClick={() => void addSelectedSqlite()}
          >
            添加所选（{selectedSqlite.length}）
          </Button>
        ]}
      >
        {scanResult ? (
          <>
            <div className="settings-hint">
              访问 {scanResult.visitedDirs} 个目录 · 耗时 {scanResult.elapsedMs}ms
              {scanResult.truncated ? ' · 已按上限截断' : ''}
            </div>
            {scanResult.files.length === 0 ? (
              <div className="settings-hint">没有找到 SQLite 文件。</div>
            ) : (
              <div className="sqlite-scan-list">
                {scanResult.files.map((file) => (
                  <label className="sqlite-scan-row" key={file.path}>
                    <Checkbox
                      checked={selectedSqlite.includes(file.path)}
                      onChange={(event) =>
                        setSelectedSqlite((previous) =>
                          event.target.checked
                            ? [...previous, file.path]
                            : previous.filter((item) => item !== file.path)
                        )
                      }
                    />
                    <span className="sqlite-scan-main">
                      <span className="sqlite-scan-name">{file.name}</span>
                      <span className="sqlite-scan-path mono" title={file.path}>
                        {file.path}
                      </span>
                    </span>
                    <span className="muted">{Math.round(file.size / 1024)} KB</span>
                  </label>
                ))}
              </div>
            )}
            {scanResult.skipped.length > 0 ? (
              <div className="settings-hint">
                跳过 {scanResult.skipped.length} 个文件（非 SQLite、超限或无法读取）。
              </div>
            ) : null}
            <div className="settings-hint">添加后固定在侧栏；可在设置中移除。</div>
          </>
        ) : null}
      </Modal>
    </Modal>
  )
}
