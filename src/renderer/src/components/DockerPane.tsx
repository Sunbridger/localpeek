import { useEffect, useMemo, useRef, useState } from 'react'
import { App, Button, Dropdown, Empty, Input, Modal, Popconfirm, Tag, Tooltip } from 'antd'
import {
  CopyOutlined,
  FileTextOutlined,
  PlayCircleOutlined,
  ReloadOutlined,
  SearchOutlined,
  StopOutlined,
  SyncOutlined
} from '@ant-design/icons'
import type { DockerContainerInfo } from '../../../shared/types'
import { api } from '../api'
import { cleanError, copyText } from '../utils'

interface DockerPaneProps {
  containers: DockerContainerInfo[]
  focusId?: string
  onUpdated: (containers: DockerContainerInfo[]) => void
}

type DockerAction = 'start' | 'stop' | 'restart'
type StateFilter = 'all' | 'running' | 'stopped'

function humanTime(value: string): string {
  return value
    .replace(/About an hour/gi, '约 1 小时')
    .replace(/(\d+)\s*seconds?/gi, '$1 秒')
    .replace(/(\d+)\s*minutes?/gi, '$1 分钟')
    .replace(/(\d+)\s*hours?/gi, '$1 小时')
    .replace(/(\d+)\s*days?/gi, '$1 天')
    .replace(/\s+/g, ' ')
    .trim()
}

function humanStatus(container: DockerContainerInfo): string {
  const raw = container.status
  const up = /^Up (.+?)(?: \((.+)\))?$/.exec(raw)
  if (up) return up[2] === 'healthy' ? `健康 · ${humanTime(up[1])}` : `运行 ${humanTime(up[1])}`
  const exited = /^Exited \(\d+\) (.+?) ago$/.exec(raw)
  if (exited) return `停止于 ${humanTime(exited[1])}前`
  return raw
}

function portChips(value: string): string[] {
  const chips = new Set<string>()
  const pattern = /(?:[\d.]+|\[::\]):(\d+)->(\d+)/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(value))) chips.add(`${match[1]}→${match[2]}`)
  if (chips.size > 0) return [...chips]
  return value ? [value] : []
}

const STATE_LABEL: Record<string, string> = {
  running: '运行中',
  exited: '已停止',
  created: '已创建',
  paused: '已暂停',
  restarting: '重启中'
}

export default function DockerPane({ containers, focusId, onUpdated }: DockerPaneProps) {
  const { message } = App.useApp()
  const [busy, setBusy] = useState<string | null>(null)
  const [logsFor, setLogsFor] = useState<DockerContainerInfo | null>(null)
  const [lines, setLines] = useState<string[]>([])
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<StateFilter>('all')
  const [search, setSearch] = useState('')
  const viewRef = useRef<HTMLPreElement | null>(null)
  const rowRefs = useRef(new Map<string, HTMLDivElement>())

  useEffect(() => {
    if (containers.length > 0) {
      setError(null)
      return
    }
    api.docker
      .status()
      .then((status) => setError(status.error))
      .catch(() => {})
  }, [containers.length])

  useEffect(() => {
    if (!focusId) return
    rowRefs.current.get(focusId)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [focusId, containers])

  useEffect(() => {
    if (!logsFor) return
    setLines([])
    const off = api.docker.onLogLines((event) => {
      if (event.id !== logsFor.id) return
      setLines((previous) => {
        const next = [...previous, ...event.lines]
        return next.length > 500 ? next.slice(next.length - 500) : next
      })
    })
    void api.docker.followLogs(logsFor.id).catch((cause) => {
      message.error(cleanError(cause))
    })
    return () => {
      off()
      void api.docker.unfollowLogs(logsFor.id).catch(() => {})
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logsFor?.id])

  useEffect(() => {
    const view = viewRef.current
    if (view) view.scrollTop = view.scrollHeight
  }, [lines])

  const focused = containers.find((item) => item.id === focusId)
  const runningCount = containers.filter((item) => item.state === 'running').length
  const stoppedCount = containers.length - runningCount
  const projectCount = new Set(
    containers.map((item) => item.composeProject).filter(Boolean)
  ).size

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return containers.filter((item) => {
      if (filter === 'running' && item.state !== 'running') return false
      if (filter === 'stopped' && item.state === 'running') return false
      if (!needle) return true
      return `${item.name} ${item.image} ${item.composeProject ?? ''} ${
        item.composeService ?? ''
      } ${item.ports}`
        .toLowerCase()
        .includes(needle)
    })
  }, [containers, filter, search])

  const groups = useMemo(() => {
    const map = new Map<string, DockerContainerInfo[]>()
    for (const container of visible) {
      const name = container.composeProject || '独立容器'
      const list = map.get(name) ?? []
      list.push(container)
      map.set(name, list)
    }
    return [...map.entries()]
  }, [visible])

  const act = async (container: DockerContainerInfo, action: DockerAction): Promise<void> => {
    const key = `${container.id}:${action}`
    setBusy(key)
    try {
      const result = await api.docker.action(container.id, action)
      onUpdated(result.containers)
      message.success(result.message)
    } catch (cause) {
      message.error(cleanError(cause))
    } finally {
      setBusy(null)
    }
  }

  const refresh = async (): Promise<void> => {
    setRefreshing(true)
    try {
      onUpdated(await api.docker.list())
    } catch (cause) {
      message.error(cleanError(cause))
    } finally {
      setRefreshing(false)
    }
  }

  const copyCommand = async (command: string): Promise<void> => {
    try {
      await copyText(command)
      message.success(`已复制：${command}`)
    } catch {
      message.error('复制失败')
    }
  }

  const commandMenu = (container: DockerContainerInfo) => ({
    items: [
      { key: `docker start ${container.name}`, label: `docker start ${container.name}` },
      { key: `docker stop ${container.name}`, label: `docker stop ${container.name}` },
      { key: `docker restart ${container.name}`, label: `docker restart ${container.name}` },
      { key: `docker logs -f ${container.name}`, label: `docker logs -f ${container.name}` }
    ],
    onClick: ({ key }: { key: string }) => void copyCommand(key)
  })

  return (
    <div className="pane">
      <div className="pane-header">
        <div>
          <div className="pane-eyebrow">
            运行时 / Docker
            {focused ? ` / ${focused.composeProject ?? '独立容器'} / ${focused.name}` : ''}
          </div>
          <div className="pane-title">
            <span>容器</span>
            <Tag color="geekblue">Docker</Tag>
          </div>
        </div>
        <div className="pane-meta">
          <span className="muted">每 6 秒自动刷新</span>
          <Button size="small" icon={<ReloadOutlined />} loading={refreshing} onClick={refresh}>
            刷新
          </Button>
        </div>
      </div>

      <div className="docker-toolbar">
        <Input
          allowClear
          size="small"
          prefix={<SearchOutlined />}
          placeholder="搜索容器、镜像或项目"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="docker-search"
        />
        <div className="docker-filter-chips">
          {(
            [
              ['all', '全部', containers.length],
              ['running', '运行中', runningCount],
              ['stopped', '已停止', stoppedCount]
            ] as const
          ).map(([value, label, count]) => (
            <button
              key={value}
              type="button"
              className={`docker-chip${filter === value ? ' is-active' : ''}`}
              onClick={() => setFilter(value)}
            >
              {label} {count}
            </button>
          ))}
        </div>
        <span className="muted docker-toolbar-count">
          显示 {visible.length} / {containers.length} · {projectCount} 个项目
        </span>
      </div>

      <div className="docker-body">
        {containers.length === 0 ? (
          <div className="center-fill">
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={error ? `Docker 不可用：${error}` : '没有发现容器'}
            >
              <div className="muted docker-hint">
                支持 Docker Desktop / OrbStack / Colima / Rancher Desktop 等 Docker
                兼容运行时；需安装 docker 命令行并启动运行时。
              </div>
            </Empty>
          </div>
        ) : visible.length === 0 ? (
          <div className="center-fill">
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有匹配的容器" />
          </div>
        ) : (
          groups.map(([project, items]) => (
            <section className="docker-group" key={project}>
              <header className="docker-group-head">
                <span>{project}</span>
                <span className="muted">
                  {items.filter((item) => item.state === 'running').length}/{items.length} 运行
                </span>
              </header>
              {items.map((container) => {
                const running = container.state === 'running'
                return (
                  <div
                    key={container.id}
                    ref={(node) => {
                      if (node) rowRefs.current.set(container.id, node)
                      else rowRefs.current.delete(container.id)
                    }}
                    className={`docker-row${focusId === container.id ? ' is-focused' : ''}`}
                  >
                    <div className="docker-cell-name">
                      <span
                        className={`status-dot ${running ? 'status-ready' : 'status-offline'}`}
                        aria-hidden="true"
                      />
                      <div className="docker-name-stack">
                        <div className="docker-name-line">
                          <span className="docker-name" title={container.name}>
                            {container.name}
                          </span>
                          <span className={`docker-state${running ? ' is-online' : ''}`}>
                            {STATE_LABEL[container.state] ?? container.state}
                          </span>
                          {container.composeService ? (
                            <span className="docker-service">{container.composeService}</span>
                          ) : null}
                        </div>
                        <div className="docker-cell-sub mono" title={container.image}>
                          {container.image}
                        </div>
                      </div>
                    </div>
                    <div className="docker-cell-ports">
                      {portChips(container.ports).map((port) => (
                        <span className="docker-port-chip mono" key={port}>
                          {port}
                        </span>
                      ))}
                    </div>
                    <div className="docker-cell-status muted">{humanStatus(container)}</div>
                    <div className="docker-actions">
                      <Tooltip title="查看日志">
                        <Button
                          size="small"
                          type="text"
                          icon={<FileTextOutlined />}
                          onClick={() => setLogsFor(container)}
                        >
                          日志
                        </Button>
                      </Tooltip>
                      {running ? (
                        <Popconfirm
                          title={`停止容器 ${container.name}？`}
                          okText="停止"
                          cancelText="取消"
                          okButtonProps={{ danger: true }}
                          onConfirm={() => void act(container, 'stop')}
                        >
                          <Tooltip title="停止">
                            <Button
                              size="small"
                              type="text"
                              danger
                              icon={<StopOutlined />}
                              loading={busy === `${container.id}:stop`}
                            />
                          </Tooltip>
                        </Popconfirm>
                      ) : (
                        <Tooltip title="启动">
                          <Button
                            size="small"
                            type="text"
                            icon={<PlayCircleOutlined />}
                            loading={busy === `${container.id}:start`}
                            onClick={() => void act(container, 'start')}
                          />
                        </Tooltip>
                      )}
                      {running ? (
                        <Popconfirm
                          title={`重启容器 ${container.name}？`}
                          okText="重启"
                          cancelText="取消"
                          onConfirm={() => void act(container, 'restart')}
                        >
                          <Tooltip title="重启">
                            <Button
                              size="small"
                              type="text"
                              icon={<SyncOutlined />}
                              loading={busy === `${container.id}:restart`}
                            />
                          </Tooltip>
                        </Popconfirm>
                      ) : null}
                      <Dropdown menu={commandMenu(container)}>
                        <Tooltip title="复制命令">
                          <Button size="small" type="text" icon={<CopyOutlined />} />
                        </Tooltip>
                      </Dropdown>
                    </div>
                  </div>
                )
              })}
            </section>
          ))
        )}
      </div>

      <Modal
        open={logsFor !== null}
        onCancel={() => setLogsFor(null)}
        footer={null}
        width={980}
        centered
        title={logsFor ? `容器日志 · ${logsFor.name}` : '容器日志'}
        className="docker-log-modal"
      >
        <div className="docker-log-meta muted">
          {logsFor ? `${logsFor.image} · ${logsFor.status}` : ''}
        </div>
        <pre ref={viewRef} className="docker-log-view mono">
          {lines.length > 0 ? lines.join('\n') : '等待日志…'}
        </pre>
      </Modal>
    </div>
  )
}
