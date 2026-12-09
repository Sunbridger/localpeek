import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Alert, App, Button, Empty, Input, Modal, Select, Table, Tag } from 'antd'
import { CodeOutlined, PlayCircleOutlined } from '@ant-design/icons'
import type { InstanceMeta, MysqlRunSqlResult } from '../../../shared/types'
import { api } from '../api'
import { cleanError } from '../utils'

interface MysqlDatabasePaneProps {
  instance: InstanceMeta
  database: string
}

const HISTORY_LIMIT = 15

function historyKey(instance: InstanceMeta, database: string): string {
  return `localpeek.mysqlSql.${instance.id}.${database}`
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

export default function MysqlDatabasePane({
  instance,
  database
}: MysqlDatabasePaneProps) {
  const { message } = App.useApp()
  const [open, setOpen] = useState(false)
  const [sql, setSql] = useState('')
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<MysqlRunSqlResult | null>(null)
  const [history, setHistory] = useState<string[]>([])
  const storageKey = historyKey(instance, database)

  useEffect(() => {
    setHistory(readHistory(storageKey))
  }, [storageKey])

  const run = async (): Promise<void> => {
    if (!sql.trim()) {
      message.error('请输入 SQL')
      return
    }
    setRunning(true)
    setError(null)
    try {
      const next = await api.mysql.runSql({
        instanceId: instance.id,
        database,
        sql
      })
      setResult(next)
      const trimmed = sql.trim()
      const merged = [trimmed, ...readHistory(storageKey).filter((item) => item !== trimmed)].slice(
        0,
        HISTORY_LIMIT
      )
      setHistory(merged)
      writeHistory(storageKey, merged)
    } catch (err) {
      setResult(null)
      setError(cleanError(err))
    } finally {
      setRunning(false)
    }
  }

  const columns = useMemo(
    () =>
      (result?.columns ?? []).map((name) => ({
        title: name,
        dataIndex: name,
        key: name,
        width: 180,
        ellipsis: true,
        render: (value: unknown) => renderCell(value)
      })),
    [result]
  )

  return (
    <div className="pane">
      <div className="pane-header">
        <div>
          <div className="pane-eyebrow">数据库 / MySQL</div>
          <div className="pane-title">
            <span>{database}</span>
            <Tag color="blue">数据库</Tag>
          </div>
        </div>
        <div className="pane-meta">
          <span>{instance.label}</span>
          <span className="mono">
            {instance.host}:{instance.port}
          </span>
          <Button
            size="small"
            type="primary"
            icon={<CodeOutlined />}
            onClick={() => setOpen(true)}
          >
            SQL 查询
          </Button>
        </div>
      </div>
      <div className="pane-body">
        <div className="center-fill">
          <CodeOutlined style={{ fontSize: 36, opacity: 0.4 }} />
          <span>用「SQL 查询」执行只读 SELECT，或展开「{database}」点击表名浏览</span>
          <span className="muted">只允许单条 SELECT / WITH，最多返回 1000 行</span>
        </div>
      </div>

      <Modal
        open={open}
        onCancel={() => setOpen(false)}
        footer={null}
        width={980}
        centered
        title={`SQL 查询 · ${database}`}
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
            onClick={() => void run()}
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
              void run()
            }
          }}
          placeholder="SELECT * FROM `table` LIMIT 100"
          spellCheck={false}
        />

        {error ? (
          <Alert
            type="error"
            showIcon
            className="mysql-sql-alert"
            title="查询失败"
            description={<span className="mono">{error}</span>}
          />
        ) : null}

        {result ? (
          <div className="mysql-sql-result">
            <div className="mysql-sql-meta muted">
              返回 {result.rows.length} 行 · 耗时 {result.elapsedMs}ms
              {result.truncated ? ' · 已截断到 1000 行' : ''}
            </div>
            <Table
              size="small"
              rowKey={(_, index) => String(index ?? 0)}
              dataSource={result.rows}
              columns={columns}
              pagination={false}
              scroll={{ x: 'max-content', y: 340 }}
              locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有返回行" /> }}
            />
            <div className="mysql-sql-executed mono muted">{result.sql}</div>
          </div>
        ) : null}
      </Modal>
    </div>
  )
}
