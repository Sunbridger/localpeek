import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  Alert,
  App,
  Button,
  Empty,
  Input,
  Modal,
  Popconfirm,
  Select,
  Spin,
  Table,
  Tag
} from 'antd'
import {
  CodeOutlined,
  DeleteOutlined,
  FileTextOutlined,
  PlayCircleOutlined,
  ReloadOutlined,
  TableOutlined
} from '@ant-design/icons'
import type { InstanceMeta, MysqlRunSqlResult, MysqlTableInfo } from '../../../shared/types'
import { api } from '../api'
import {
  cleanError,
  formatBytes,
  formatDateTime,
  shortFileName,
  shortParentPath
} from '../utils'

interface SqliteFilePaneProps {
  instance: InstanceMeta
  onOpenTable: (table: string) => void
  onRemoved: () => void
}

const HISTORY_LIMIT = 15

function historyKey(instanceId: string): string {
  return `localpeek.sqliteSql.${instanceId}`
}

function readHistory(key: string): string[] {
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is string => typeof item === 'string').slice(0, HISTORY_LIMIT)
  } catch {
    return []
  }
}

function writeHistory(key: string, values: string[]): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(values.slice(0, HISTORY_LIMIT)))
  } catch {
    // localStorage 不可用时仅保留会话内历史
  }
}

function renderCell(value: unknown): ReactNode {
  if (value === null || value === undefined) return <span className="cell-null">NULL</span>
  if (typeof value === 'object') return <span className="mono">{JSON.stringify(value)}</span>
  return String(value)
}

export default function SqliteFilePane({
  instance,
  onOpenTable,
  onRemoved
}: SqliteFilePaneProps) {
  const { message } = App.useApp()
  const [tables, setTables] = useState<MysqlTableInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [sqlOpen, setSqlOpen] = useState(false)
  const [sql, setSql] = useState('')
  const [running, setRunning] = useState(false)
  const [sqlError, setSqlError] = useState<string | null>(null)
  const [sqlResult, setSqlResult] = useState<MysqlRunSqlResult | null>(null)
  const [history, setHistory] = useState<string[]>([])
  const storageKey = historyKey(instance.id)

  const loadTables = async (): Promise<void> => {
    setLoading(true)
    setError(null)
    try {
      setTables(await api.sqlite.tables(instance.id))
    } catch (cause) {
      setError(cleanError(cause))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    setHistory(readHistory(storageKey))
    void loadTables()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instance.id])

  const runSql = async (): Promise<void> => {
    if (!sql.trim()) {
      message.error('请输入 SQL')
      return
    }
    setRunning(true)
    setSqlError(null)
    try {
      const result = await api.sqlite.runSql({
        instanceId: instance.id,
        database: 'main',
        sql
      })
      setSqlResult(result)
      const trimmed = sql.trim()
      const merged = [trimmed, ...readHistory(storageKey).filter((item) => item !== trimmed)].slice(
        0,
        HISTORY_LIMIT
      )
      setHistory(merged)
      writeHistory(storageKey, merged)
    } catch (cause) {
      setSqlResult(null)
      setSqlError(cleanError(cause))
    } finally {
      setRunning(false)
    }
  }

  const removeFile = async (): Promise<void> => {
    try {
      await api.sqlite.remove(instance.id)
      message.success(`已移除 ${instance.label}`)
      onRemoved()
    } catch (cause) {
      message.error(cleanError(cause))
    }
  }

  const columns = useMemo(
    () =>
      (sqlResult?.columns ?? []).map((name) => ({
        title: name,
        dataIndex: name,
        key: name,
        width: 180,
        ellipsis: true,
        render: (value: unknown) => renderCell(value)
      })),
    [sqlResult]
  )

  return (
    <div className="pane">
      <div className="pane-header">
        <div>
          <div className="pane-eyebrow">数据库 / SQLite</div>
          <div className="pane-title">
            <span className="sqlite-file-title">{shortFileName(instance.label, 32)}</span>
            <Tag color="purple">SQLite</Tag>
          </div>
        </div>
        <div className="pane-meta">
          <span className="mono sqlite-path">{shortParentPath(instance.path, 40)}</span>
          {instance.size !== undefined ? <span>{formatBytes(instance.size)}</span> : null}
          {instance.mtime ? <span>修改于 {formatDateTime(instance.mtime)}</span> : null}
          <Button size="small" icon={<ReloadOutlined />} loading={loading} onClick={loadTables}>
            刷新
          </Button>
          <Button
            size="small"
            type="primary"
            icon={<CodeOutlined />}
            onClick={() => setSqlOpen(true)}
          >
            SQL 查询
          </Button>
          <Popconfirm
            title={`移除 ${instance.label}？`}
            description="只从 LocalPeek 移除，不会删除磁盘上的文件。"
            okText="移除"
            cancelText="取消"
            okButtonProps={{ danger: true }}
            onConfirm={() => void removeFile()}
          >
            <Button size="small" danger icon={<DeleteOutlined />} aria-label="移除 SQLite 文件" />
          </Popconfirm>
        </div>
      </div>

      <div className="pane-body sqlite-body">
        {error ? (
          <Alert
            type="error"
            showIcon
            title="无法读取数据库"
            description={<span className="mono">{error}</span>}
          />
        ) : loading ? (
          <div className="center-fill">
            <Spin />
          </div>
        ) : tables.length === 0 ? (
          <div className="center-fill">
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="这个文件里还没有表或视图"
            />
          </div>
        ) : (
          <div className="sqlite-tables">
            {tables.map((table) => (
              <button
                key={table.name}
                type="button"
                className="sqlite-table-card"
                onClick={() => onOpenTable(table.name)}
              >
                <span className="sqlite-table-icon">
                  {table.engine === 'view' ? <FileTextOutlined /> : <TableOutlined />}
                </span>
                <span className="sqlite-table-main">
                  <span className="sqlite-table-name">{table.name}</span>
                  <span className="sqlite-table-meta">
                    {table.engine === 'view' ? '视图' : '数据表'}
                  </span>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      <Modal
        open={sqlOpen}
        onCancel={() => setSqlOpen(false)}
        footer={null}
        width={960}
        centered
        title={`SQL 查询 · ${instance.label}`}
        className="mysql-sql-modal"
        destroyOnHidden
      >
        <div className="mysql-sql-toolbar">
          <span className="muted">只读：仅 SELECT / WITH，最多 1000 行</span>
          {history.length > 0 ? (
            <Select
              size="small"
              placeholder="历史查询"
              style={{ width: 240 }}
              options={history.map((item) => ({
                value: item,
                label: item.length > 42 ? `${item.slice(0, 42)}…` : item
              }))}
              onChange={(value: string) => setSql(value)}
            />
          ) : null}
          <Button
            type="primary"
            size="small"
            icon={<PlayCircleOutlined />}
            loading={running}
            onClick={() => void runSql()}
          >
            执行 ⌘↵
          </Button>
        </div>
        <Input.TextArea
          className="mono mysql-sql-input"
          autoSize={{ minRows: 6, maxRows: 14 }}
          value={sql}
          onChange={(event) => setSql(event.target.value)}
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
              event.preventDefault()
              void runSql()
            }
          }}
          placeholder="SELECT * FROM users LIMIT 100"
          spellCheck={false}
        />
        {sqlError ? (
          <Alert
            type="error"
            showIcon
            className="mysql-sql-alert"
            title="查询失败"
            description={<span className="mono">{sqlError}</span>}
          />
        ) : null}
        {sqlResult ? (
          <div className="mysql-sql-result">
            <div className="mysql-sql-meta muted">
              返回 {sqlResult.rows.length} 行 · 耗时 {sqlResult.elapsedMs}ms
              {sqlResult.truncated ? ' · 已截断到 1000 行' : ''}
            </div>
            <Table
              size="small"
              rowKey={(_, index) => String(index ?? 0)}
              dataSource={sqlResult.rows}
              columns={columns}
              pagination={false}
              scroll={{ x: 'max-content', y: 340 }}
              locale={{
                emptyText: (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有返回行" />
                )
              }}
            />
            <div className="mysql-sql-executed mono muted">{sqlResult.sql}</div>
          </div>
        ) : null}
      </Modal>
    </div>
  )
}
