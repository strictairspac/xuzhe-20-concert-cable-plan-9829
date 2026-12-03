import { useState } from 'react'
import { rowTime } from '../../core/workspace'
import {
  LANE_HINT,
  LANE_LABEL,
  laneStatus,
  slotOccupancy,
  staleReports,
  trayName,
  zonesUsedByRoute,
  routeLength,
  cableLength,
} from '../../domain/verify'
import type { ContinuityReport, LaneId, VerifyBoard } from '../../domain/verify'
import type { Item } from '../../core/types'
import { Button, StatusPill } from '../../library'
import ReportForm from './ReportForm'
import type { ReportInput } from './ReportForm'
import RelayEditor from './RelayEditor'

const STATUS_META = {
  unlaid: { tone: 'neutral' as const, label: '未铺线' },
  pending: { tone: 'neutral' as const, label: '待实测' },
  passed: { tone: 'good' as const, label: '测通' },
  failed: { tone: 'warn' as const, label: '实测为断' },
}

type Props = {
  board: VerifyBoard
  items: Item[]
  circuitId: string
  lane: LaneId
  canEdit: boolean
  onAddReport: (input: ReportInput) => string
  onRemoveReport: (id: string) => string
  onRelay: (circuitId: string, lane: LaneId, trayIds: string[], reason: string) => string
}

function ReportRows({ reports, items, lane, onRemove, canEdit }: {
  reports: ContinuityReport[]
  items: Item[]
  lane: LaneId
  onRemove: (id: string) => string
  canEdit: boolean
}) {
  const [error, setError] = useState('')
  if (!reports.length) return <div className="empty report-empty" data-testid={'report-empty-' + lane}>本版走线还没有通断记录，按实际测量顺序收录后在此排列。</div>
  return <div className="table-scroll report-table-scroll">
    <table aria-label={LANE_LABEL[lane] + '通断记录（按实测先后）'} data-testid={'report-list-' + lane}>
      <thead><tr><th scope="col">实测序</th><th scope="col">实测时间</th><th scope="col">回报时间</th><th scope="col">通断</th><th scope="col">实测人</th><th scope="col">备注</th>{canEdit && <th scope="col">操作</th>}</tr></thead>
      <tbody>
        {reports.map((report, index) => <tr key={report.id} data-testid={'report-row-' + report.id} className={index === reports.length - 1 ? 'report-latest' : ''}>
          <th scope="row"><span className="measured-order">{index + 1}</span>{index === reports.length - 1 && <small className="latest-tag">最新实测</small>}</th>
          <td>{rowTime(report.measuredAt)}</td>
          <td className="muted">{rowTime(report.receivedAt)}</td>
          <td><StatusPill tone={report.pass ? 'good' : 'warn'}>{report.pass ? '通' : '断'}</StatusPill></td>
          <td>{report.tester || '—'}</td>
          <td>{report.note || '—'}</td>
          {canEdit && <td><Button className="small-button" aria-label={'删除记录 ' + rowTime(report.measuredAt)} data-testid={'report-delete-' + report.id}
            onClick={() => { const message = onRemove(report.id); if (message) setError(message) }}>删除</Button></td>}
        </tr>)}
      </tbody>
    </table>
    {error && <p role="alert" className="feedback">{error}</p>}
    <p className="order-note">列表按实测时间先后排列；回报乱序到达时，以实测先后为准，最后一条实测决定本路结论。</p>
  </div>
}

export default function RouteCard({ board, items, circuitId, lane, canEdit, onAddReport, onRemoveReport, onRelay }: Props) {
  const [relaying, setRelaying] = useState(false)
  const status = laneStatus(board, circuitId, lane)
  const history = staleReports(board, circuitId, lane)
  const slots = slotOccupancy(board, circuitId, items)
  const cable = cableLength(items, circuitId)
  const revisionNoById = new Map(board.revisions.map(rev => [rev.id, rev.no]))
  const meta = STATUS_META[status.state]
  const zones = status.revision ? zonesUsedByRoute(board.zones, status.revision.trayIds) : []
  const totalLength = status.revision ? routeLength(items, status.revision.trayIds) : 0

  return <section className={'panel route-card route-' + lane} data-testid={'route-card-' + lane}>
    <header className="route-head">
      <div>
        <h2>{LANE_LABEL[lane]}<span className="lane-hint">{LANE_HINT[lane]}</span></h2>
        {status.revision
          ? <p className="route-meta">现用版本 v{status.revision.no} · 铺设于 {rowTime(status.revision.laidAt)}{status.revision.reason ? ' · ' + status.revision.reason : ''}</p>
          : <p className="route-meta">尚未配置现用走线。</p>}
      </div>
      <StatusPill tone={meta.tone} data-testid={'route-status-' + lane}>{meta.label}</StatusPill>
    </header>

    {status.revision && <>
      <div className="route-path" data-testid={'route-path-' + lane} aria-label={LANE_LABEL[lane] + '实际走线'}>
        <ol className="path-chain">
          {status.revision.trayIds.map((trayId, index) => <li key={trayId + '-' + index}>
            {index > 0 && <span className="path-arrow" aria-hidden="true">→</span>}
            <span className="path-tray" data-testid={'path-tray-' + lane + '-' + trayId}>
              <strong>{trayName(items, trayId)}</strong><small>{trayId}</small>
            </span>
          </li>)}
        </ol>
        <div className="route-tags">
          <span className="route-length">实长 {totalLength} m{cable > 0 && <> / 线盘 {cable} m</>}</span>
          <span className="zone-tag-line">故障区：
            {zones.length
              ? zones.map(zone => <span key={zone.id} className="zone-chip" data-testid={'route-zone-' + lane + '-' + zone.id}>{zone.name}</span>)
              : <span className="zone-chip zone-none">未归区</span>}
          </span>
        </div>
      </div>

      <div className="slot-line" data-testid={'slot-line-' + lane}>
        <span className="slot-title">所经线槽线位</span>
        {slots.filter(row => status.revision!.trayIds.includes(row.trayId)).map(row => (
          <span key={row.trayId} className={'slot-chip' + (row.overCapacity ? ' is-over' : '')} title={row.occupants.map(o => LANE_LABEL[o.lane]).join(' + ')}>
            {row.trayName} <b>{row.used}/{row.quota || '?'}</b> 线位
          </span>
        ))}
      </div>

      <ReportForm circuitId={circuitId} lane={lane} canEdit={canEdit} onSubmit={onAddReport} />
      <h3 className="records-title">通断记录（按实测先后）</h3>
      <ReportRows reports={status.ordered} items={items} lane={lane} onRemove={onRemoveReport} canEdit={canEdit} />

      {history.length > 0 && <details className="report-history" data-testid={'report-history-' + lane}>
        <summary>旧版走线记录（{history.length} 条，改铺后不计入现用结论）</summary>
        <ul className="history-list">
          {history.map(report => <li key={report.id}>
            <StatusPill tone={report.pass ? 'good' : 'warn'}>{report.pass ? '通' : '断'}</StatusPill>
            <span>v{revisionNoById.get(report.revisionId) ?? '?'} · {rowTime(report.measuredAt)} · {report.tester || '未填实测人'}{report.note ? ' · ' + report.note : ''}</span>
          </li>)}
        </ul>
      </details>}
    </>}

    <div className="actions action-row route-actions">
      <Button data-testid={'relay-open-' + lane} disabled={!canEdit} onClick={() => setRelaying(true)}>
        {status.revision ? '改铺' + LANE_LABEL[lane] + '（重新测）' : '铺设' + LANE_LABEL[lane] + '走线'}
      </Button>
      {!canEdit && <small className="muted">访客只读，不能改铺或录入。</small>}
    </div>

    {relaying && <RelayEditor
      lane={lane}
      items={items}
      initialTrays={status.revision?.trayIds ?? []}
      cableLength={cable}
      onSubmit={(trayIds, reason) => onRelay(circuitId, lane, trayIds, reason)}
      onClose={() => setRelaying(false)}
    />}
  </section>
}
