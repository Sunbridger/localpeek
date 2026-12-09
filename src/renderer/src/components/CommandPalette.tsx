import { useEffect, useMemo, useState, type KeyboardEvent } from 'react'
import { Input, Modal } from 'antd'
import {
  DatabaseOutlined,
  GlobalOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  SettingOutlined
} from '@ant-design/icons'
import type { InstanceMeta, WebAppInfo, WebAppRole } from '../../../shared/types'
import { instanceKey, webKey } from '../utils'

const ROLE_LABEL: Record<WebAppRole, string> = {
  frontend: '前端',
  backend: '后端',
  web: 'Web'
}

const STATUS_LABEL: Record<InstanceMeta['status'], string> = {
  ready: '就绪',
  needCredentials: '需要凭据',
  error: '连接失败',
  checking: '检查中'
}

type PaletteKind = 'Web' | 'DB' | '操作'

interface PaletteItem {
  id: string
  kind: PaletteKind
  title: string
  hint: string
  search: string
  run: () => void
}

interface CommandPaletteProps {
  open: boolean
  instances: InstanceMeta[]
  webApps: WebAppInfo[]
  onClose: () => void
  onNavigate: (key: string) => void
  onOpenSettings: () => void
  onAddConnection: () => void
  onRescan: () => void
  onOpenWeb: () => void
}

export default function CommandPalette({
  open,
  instances,
  webApps,
  onClose,
  onNavigate,
  onOpenSettings,
  onAddConnection,
  onRescan,
  onOpenWeb
}: CommandPaletteProps) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)

  const items = useMemo<PaletteItem[]>(() => {
    const list: PaletteItem[] = []
    for (const app of webApps) {
      const name = app.project || '未识别项目'
      list.push({
        id: `web:${app.port}`,
        kind: 'Web',
        title: `${name}  :${app.port}`,
        hint: `${app.online ? '在线' : '离线'} · ${ROLE_LABEL[app.role]}${
          app.title ? ` · ${app.title}` : ''
        }`,
        search: `${name} ${app.port} ${app.title ?? ''} ${app.commandLine ?? ''} ${app.command}`,
        run: () => onNavigate(webKey(app.port))
      })
    }
    for (const instance of instances) {
      list.push({
        id: `db:${instance.id}`,
        kind: 'DB',
        title: instance.label,
        hint: `${instance.kind.toUpperCase()} · ${instance.host}:${instance.port} · ${
          STATUS_LABEL[instance.status]
        }`,
        search: `${instance.label} ${instance.kind} ${instance.host} ${instance.port}`,
        run: () => onNavigate(instanceKey(instance.id))
      })
    }
    list.push(
      {
        id: 'action:web',
        kind: '操作',
        title: '打开 Web 应用总览',
        hint: '项目与端口管理',
        search: 'web 应用 端口 项目',
        run: onOpenWeb
      },
      {
        id: 'action:rescan',
        kind: '操作',
        title: '重新扫描',
        hint: '刷新数据库与 Web 端口',
        search: '扫描 刷新 rescan',
        run: onRescan
      },
      {
        id: 'action:add',
        kind: '操作',
        title: '添加数据库连接',
        hint: 'MySQL / Redis',
        search: '添加 连接 mysql redis',
        run: onAddConnection
      },
      {
        id: 'action:settings',
        kind: '操作',
        title: '打开设置',
        hint: '外观、扫描范围、更新',
        search: '设置 配置 settings',
        run: onOpenSettings
      }
    )
    return list
  }, [instances, webApps, onNavigate, onOpenWeb, onRescan, onAddConnection, onOpenSettings])

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const matched = needle
      ? items.filter((item) => item.search.toLowerCase().includes(needle))
      : items
    return matched.slice(0, 30)
  }, [items, query])

  useEffect(() => {
    if (!open) return
    setQuery('')
    setActive(0)
  }, [open])

  useEffect(() => {
    setActive(0)
  }, [query])

  const run = (item: PaletteItem | undefined): void => {
    if (!item) return
    onClose()
    item.run()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive((value) => Math.min(value + 1, Math.max(filtered.length - 1, 0)))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((value) => Math.max(value - 1, 0))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      run(filtered[active] ?? filtered[0])
    }
  }

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      closable={false}
      width={620}
      centered
      className="command-palette-modal"
      styles={{ body: { padding: 0 } }}
    >
      <div className="command-palette">
        <Input
          autoFocus
          allowClear
          variant="borderless"
          size="large"
          className="command-palette-input"
          prefix={<SearchOutlined />}
          placeholder="搜索项目、端口、数据库或操作"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={onKeyDown}
        />
        <div className="command-palette-list">
          {filtered.length === 0 ? (
            <div className="command-palette-empty">没有匹配的项目或操作</div>
          ) : (
            filtered.map((item, index) => (
              <button
                key={item.id}
                type="button"
                className={`command-palette-item${index === active ? ' is-active' : ''}`}
                onMouseEnter={() => setActive(index)}
                onClick={() => run(item)}
              >
                <span
                  className={`command-palette-kind ${
                    item.kind === 'Web'
                      ? 'kind-web'
                      : item.kind === 'DB'
                        ? 'kind-db'
                        : 'kind-action'
                  }`}
                >
                  {item.kind === 'Web' ? (
                    <GlobalOutlined />
                  ) : item.kind === 'DB' ? (
                    <DatabaseOutlined />
                  ) : item.title.includes('设置') ? (
                    <SettingOutlined />
                  ) : item.title.includes('扫描') ? (
                    <ReloadOutlined />
                  ) : (
                    <PlusOutlined />
                  )}
                </span>
                <span className="command-palette-main">
                  <span className="command-palette-title">{item.title}</span>
                  <span className="command-palette-hint">{item.hint}</span>
                </span>
              </button>
            ))
          )}
        </div>
        <div className="command-palette-foot">
          <span>↑↓ 选择</span>
          <span>↵ 打开</span>
          <span>Esc 关闭</span>
          <span className="command-palette-foot-right">⌘⇧L 随时唤起</span>
        </div>
      </div>
    </Modal>
  )
}
