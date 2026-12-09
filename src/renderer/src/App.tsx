import { useCallback, useEffect, useMemo, useState } from 'react'
import { App as AntApp, Button, Spin, Splitter, theme } from 'antd'
import {
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  SettingOutlined
} from '@ant-design/icons'
import { APP_NAME, APP_SUBTITLE } from '../../shared/appInfo'
import type {
  DockerContainerInfo,
  InstanceMeta,
  ScanResult,
  ThemeMode,
  WebAppInfo
} from '../../shared/types'
import appIcon from './assets/app-icon.png'
import { api } from './api'
import CommandPalette from './components/CommandPalette'
import DockerPane from './components/DockerPane'
import SqliteFilePane from './components/SqliteFilePane'
import InstancePane from './components/InstancePane'
import ManualAddModal from './components/ManualAddModal'
import SettingsModal from './components/SettingsModal'
import MysqlDatabasePane from './components/MysqlDatabasePane'
import MysqlTablePane from './components/MysqlTablePane'
import Sidebar from './components/Sidebar'
import WebAppsPane from './components/WebAppsPane'
import Welcome from './components/Welcome'
import {
  cleanError,
  databaseKey,
  tableKey,
  dockerKey,
  formatTime,
  instanceKey,
  parseSelection,
  webKey
} from './utils'

export default function App({
  dark,
  themeMode,
  onThemeModeChange
}: {
  dark: boolean
  themeMode: ThemeMode
  onThemeModeChange: (mode: ThemeMode) => void
}) {
  const { message } = AntApp.useApp()
  const { token } = theme.useToken()
  const [instances, setInstances] = useState<InstanceMeta[]>([])
  const [webApps, setWebApps] = useState<WebAppInfo[]>([])
  const [dockerContainers, setDockerContainers] = useState<DockerContainerInfo[]>([])
  const [scanning, setScanning] = useState(false)
  const [scanned, setScanned] = useState<Pick<
    ScanResult,
    'scannedAt' | 'dockerAvailable'
  > | null>(null)
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [expandedKeys, setExpandedKeys] = useState<string[]>([])
  const [addOpen, setAddOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)

  const runScan = useCallback(async () => {
    setScanning(true)
    try {
      const result = await api.scan()
      setInstances(result.instances)
      setWebApps(result.webApps)
      setScanned({
        scannedAt: result.scannedAt,
        dockerAvailable: result.dockerAvailable
      })
      setSelectedKey((previous) => {
        const current = parseSelection(previous)
        if (!current || current.type === 'web' || current.type === 'docker') return previous
        return result.instances.some((instance) => instance.id === current.instanceId)
          ? previous
          : null
      })
    } catch (error) {
      message.error(`扫描失败：${cleanError(error)}`)
    } finally {
      setScanning(false)
    }
  }, [message])

  useEffect(() => {
    runScan()
  }, [runScan])

  useEffect(() => {
    let cancelled = false
    const load = (): void => {
      api.docker
        .list()
        .then((list) => {
          if (!cancelled) setDockerContainers(list)
        })
        .catch(() => {})
    }
    load()
    const timer = setInterval(load, 6000)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [])

  const portCount = instances.length + webApps.length
  const selection = parseSelection(selectedKey)
  const selectedInstance = useMemo(() => {
    if (!selection || selection.type === 'web' || selection.type === 'docker') return undefined
    return instances.find((instance) => instance.id === selection.instanceId)
  }, [instances, selection])

  const sortedInstances = useMemo(
    () =>
      [...instances].sort(
        (a, b) => a.kind.localeCompare(b.kind) || a.port - b.port || a.label.localeCompare(b.label)
      ),
    [instances]
  )

  const navigate = useCallback(
    (key: string) => {
      setSelectedKey(key)
      const next = parseSelection(key)
      if (!next) return
      if (next.type === 'web') {
        setExpandedKeys((previous) =>
          previous.includes('group|web') ? previous : [...previous, 'group|web']
        )
        return
      }
      if (next.type === 'docker') {
        setExpandedKeys((previous) =>
          previous.includes('group|docker') ? previous : [...previous, 'group|docker']
        )
        return
      }
      const target = instances.find((instance) => instance.id === next.instanceId)
      setExpandedKeys((previous) => {
        const keys = new Set(previous)
        if (target) keys.add(`group|${target.kind}`)
        keys.add(instanceKey(next.instanceId))
        if (next.type === 'database' || next.type === 'table') {
          keys.add(databaseKey(next.instanceId, next.database))
        }
        return [...keys]
      })
    },
    [instances]
  )

  useEffect(() => {
    const offNavigate = api.onNavigate((port) => navigate(webKey(port)))
    const offOpenSettings = api.onOpenSettings(() => setSettingsOpen(true))
    const offOpenPalette = api.onOpenPalette(() => setPaletteOpen(true))
    const offWebApps = api.web.onAppsUpdated((event) => {
      setWebApps(event.apps)
    })
    const offScanResult = api.onScanResult((result) => {
      setInstances(result.instances)
      setWebApps(result.webApps)
      setScanned({
        scannedAt: result.scannedAt,
        dockerAvailable: result.dockerAvailable
      })
      setSelectedKey((previous) => {
        const current = parseSelection(previous)
        if (!current || current.type === 'web' || current.type === 'docker') return previous
        return result.instances.some((instance) => instance.id === current.instanceId)
          ? previous
          : null
      })
    })
    return () => {
      offNavigate()
      offOpenSettings()
      offOpenPalette()
      offWebApps()
      offScanResult()
    }
  }, [navigate])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPaletteOpen(true)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const handleTreeSelect = useCallback((key: string) => {
    setSelectedKey(key)
  }, [])

  const handleUpdated = useCallback((updated: InstanceMeta) => {
    setInstances((previous) =>
      previous.map((instance) => (instance.id === updated.id ? updated : instance))
    )
  }, [])

  const handleRemoveManual = useCallback(
    async (instanceId: string) => {
      try {
        await api.removeManual(instanceId)
        setInstances((previous) => previous.filter((instance) => instance.id !== instanceId))
        setSelectedKey((previous) => {
          const current = parseSelection(previous)
          return current &&
        current.type !== 'web' &&
        current.type !== 'docker' &&
        current.instanceId === instanceId
            ? null
            : previous
        })
        message.success('已移除手动连接')
      } catch (error) {
        message.error(cleanError(error))
      }
    },
    [message]
  )

  const toggleGroup = useCallback((groupKey: string) => {
    setExpandedKeys((previous) =>
      previous.includes(groupKey)
        ? previous.filter((key) => key !== groupKey)
        : [...previous, groupKey]
    )
  }, [])

  const handleWebAppsUpdated = useCallback((apps: WebAppInfo[]) => {
    setWebApps(apps)
  }, [])

  const handleAdded = useCallback(
    (instance: InstanceMeta) => {
      setInstances((previous) => {
        const exists = previous.some((item) => item.id === instance.id)
        return exists
          ? previous.map((item) => (item.id === instance.id ? instance : item))
          : [...previous, instance]
      })
      navigate(instanceKey(instance.id))
    },
    [navigate]
  )

  const content = (() => {
    if (selection?.type === 'docker') {
      return (
        <DockerPane
          containers={dockerContainers}
          focusId={selection.containerId}
          onUpdated={setDockerContainers}
        />
      )
    }
    if (selection?.type === 'web') {
      return (
        <WebAppsPane
          webApps={webApps}
          focusPort={selection.port}
          onWebAppsUpdated={handleWebAppsUpdated}
        />
      )
    }
    if (selection?.type === 'instance' && selectedInstance) {
      if (selectedInstance.kind === 'sqlite') {
        return (
          <SqliteFilePane
            instance={selectedInstance}
            onOpenTable={(table) => navigate(tableKey(selectedInstance.id, 'main', table))}
            onRemoved={() => {
              setInstances((previous) =>
                previous.filter((item) => item.id !== selectedInstance.id)
              )
              setSelectedKey(null)
            }}
          />
        )
      }
      return (
        <InstancePane
          key={selectedInstance.id}
          instance={selectedInstance}
          onUpdated={handleUpdated}
          onOpenDatabase={(instanceId, database) => navigate(databaseKey(instanceId, database))}
          onRemoveManual={handleRemoveManual}
        />
      )
    }
    if (selection?.type === 'database' && selectedInstance) {
      if (selectedInstance.kind === 'sqlite') {
        return (
          <SqliteFilePane
            instance={selectedInstance}
            onOpenTable={(table) => navigate(tableKey(selectedInstance.id, 'main', table))}
            onRemoved={() => {
              setInstances((previous) =>
                previous.filter((item) => item.id !== selectedInstance.id)
              )
              setSelectedKey(null)
            }}
          />
        )
      }
      if (selectedInstance.kind === 'redis' && selectedInstance.status === 'ready') {
        return (
          <InstancePane
            key={`${selectedInstance.id}:${selection.database}`}
            instance={selectedInstance}
            initialDb={Number(selection.database)}
            onUpdated={handleUpdated}
            onOpenDatabase={(instanceId, database) => navigate(databaseKey(instanceId, database))}
            onRemoveManual={handleRemoveManual}
          />
        )
      }
      if (selectedInstance.status !== 'ready') {
        return (
          <InstancePane
            key={selectedInstance.id}
            instance={selectedInstance}
            onUpdated={handleUpdated}
            onOpenDatabase={(instanceId, database) => navigate(databaseKey(instanceId, database))}
            onRemoveManual={handleRemoveManual}
          />
        )
      }
      return (
        <MysqlDatabasePane
          key={selectedKey}
          instance={selectedInstance}
          database={selection.database}
        />
      )
    }
    if (selection?.type === 'table' && selectedInstance) {
      if (selectedInstance.kind === 'sqlite' && selectedInstance.status === 'ready') {
        return (
          <MysqlTablePane
            key={selectedKey}
            source="sqlite"
            instance={selectedInstance}
            database="main"
            table={selection.table}
          />
        )
      }
      if (selectedInstance.status !== 'ready') {
        return (
          <InstancePane
            key={selectedInstance.id}
            instance={selectedInstance}
            onUpdated={handleUpdated}
            onOpenDatabase={(instanceId, database) => navigate(databaseKey(instanceId, database))}
            onRemoveManual={handleRemoveManual}
          />
        )
      }
      return (
        <MysqlTablePane
          key={selectedKey}
          instance={selectedInstance}
          database={selection.database}
          table={selection.table}
        />
      )
    }
    return (
      <Welcome
        instances={instances}
        webCount={webApps.length}
        scannedAt={scanned?.scannedAt ?? 0}
        scanning={scanning}
        onScan={runScan}
        onAdd={() => setAddOpen(true)}
        onOpenInstance={(instanceId) => navigate(instanceKey(instanceId))}
        onOpenWeb={() => navigate(webKey())}
      />
    )
  })()

  return (
    <div className={`app ${dark ? 'theme-dark' : 'theme-light'}`} style={{ background: token.colorBgLayout }}>
      <header
        className="app-header"
        style={{ background: token.colorBgContainer, borderColor: token.colorBorderSecondary }}
      >
        <button
          type="button"
          className="brand brand-home"
          title="回到首页"
          onClick={() => setSelectedKey(null)}
        >
          <img className="brand-logo" src={appIcon} alt={APP_NAME} />
          <div>
            <div className="brand-title">{APP_NAME}</div>
            <div className="brand-sub">{APP_SUBTITLE}</div>
          </div>
        </button>
        <div className="header-actions">
          {scanning ? (
            <span
              className="header-status"
              style={{
                background: token.colorFillQuaternary,
                borderColor: token.colorBorderSecondary
              }}
            >
              <Spin size="small" />
              <span>正在扫描</span>
            </span>
          ) : scanned ? (
            <div
              className="header-status"
              style={{
                background: token.colorFillQuaternary,
                borderColor: token.colorBorderSecondary
              }}
              title={`上次扫描 ${formatTime(scanned.scannedAt)}`}
            >
              <span className="status-dot status-ready" />
              <span>{portCount} 个端口</span>
              <span className="header-status-divider" />
              <span className="header-status-time mono">{formatTime(scanned.scannedAt)}</span>
            </div>
          ) : null}
          <Button
            title="搜索（⌘K）"
            aria-label="搜索"
            icon={<SearchOutlined />}
            onClick={() => setPaletteOpen(true)}
          />
          <Button icon={<PlusOutlined />} onClick={() => setAddOpen(true)}>
            新建
          </Button>
          <Button type="primary" icon={<ReloadOutlined />} loading={scanning} onClick={runScan}>
            重新扫描
          </Button>
        </div>
      </header>

      <div className="app-body">
        <Splitter className="main-splitter">
          <Splitter.Panel defaultSize={300} min={230} max={620} style={{ overflow: 'hidden' }}>
            <aside
              className="sidebar"
              style={{ background: token.colorBgContainer }}
            >
              <Sidebar
                instances={sortedInstances}
                webApps={webApps}
                dockerContainers={dockerContainers}
                selectedKey={selectedKey}
                expandedKeys={expandedKeys}
                onSelect={handleTreeSelect}
                onExpand={setExpandedKeys}
                onToggleGroup={toggleGroup}
                onError={(text) => message.error(text)}
                onSearch={() => setPaletteOpen(true)}
              />
              <div
                className="sidebar-footer"
                style={{ borderColor: token.colorBorderSecondary }}
              >
                <div className="sidebar-footer-actions">
                  <Button
                    type="text"
                    size="small"
                    icon={<SettingOutlined />}
                    onClick={() => setSettingsOpen(true)}
                  >
                    设置
                  </Button>
                </div>
              </div>
            </aside>
          </Splitter.Panel>

          <Splitter.Panel style={{ overflow: 'hidden' }}>
            <main className="content">
              {content}
            </main>
          </Splitter.Panel>
        </Splitter>
      </div>

      <CommandPalette
        open={paletteOpen}
        instances={instances}
        webApps={webApps}
        onClose={() => setPaletteOpen(false)}
        onNavigate={(key) => navigate(key)}
        onOpenSettings={() => setSettingsOpen(true)}
        onAddConnection={() => setAddOpen(true)}
        onRescan={() => void runScan()}
        onOpenWeb={() => navigate(webKey())}
      />
      <ManualAddModal open={addOpen} onClose={() => setAddOpen(false)} onAdded={handleAdded} />
      <SettingsModal
        open={settingsOpen}
        themeMode={themeMode}
        onThemeModeChange={onThemeModeChange}
        onClose={() => setSettingsOpen(false)}
        onWebAppsUpdated={handleWebAppsUpdated}
        onScan={runScan}
      />
    </div>
  )
}
