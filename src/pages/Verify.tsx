import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { meta, rowTime } from '../core/workspace'
import { assessBoard, isCircuitItem } from '../domain/verify'
import type { LaneId } from '../domain/verify'
import { useWorkspace, workspace } from '../store'
import { Button, StatusPill } from '../library'
import SectionHead from '../components/SectionHead'
import ZonePanel from '../components/verify/VerifyZonePanel'
import RouteCard from '../components/verify/RouteCard'
import type { ReportInput } from '../components/verify/ReportForm'

export default function Verify() {
  const { items, role, verify } = useWorkspace()
  const [error, setError] = useState('')
  const circuitItems = items.filter(isCircuitItem)
  const storedCircuitValid = circuitItems.some(item => item.id === verify.criticalId)
  const circuitId = storedCircuitValid ? verify.criticalId : (circuitItems[0]?.id ?? '')
  // 选用当前有效的关键线路来评估；切换选择会持久化到验线板。
  const board = useMemo(() => ({ ...verify, criticalId: circuitId }), [verify, circuitId])
  const gate = useMemo(() => assessBoard(board, items), [board, items])
  const canEdit = role !== 'reader'
  const latestMark = verify.marks[0]
  const markValid = Boolean(latestMark && latestMark.signature === gate.signature)

  function handle(action: () => string) {
    setError(action() || '')
  }

  if (!circuitItems.length) {
    return <main data-testid="verify-page">
      <SectionHead title={meta.modules[3]} hint="为彩排前的关键线路配置主备两路，并按实际走线收通断记录。" />
      <section className="empty">还没有类型为「线路」的信号记录。请先在{meta.modules[1]}录入关键线路。
        <p><Link className="app-link" to="/records">前往{meta.modules[1]}</Link></p>
      </section>
    </main>
  }

  return <main data-testid="verify-page">
    <SectionHead title={meta.modules[3]} hint="主备两路按实际铺设走线收通断；乱序回报以实测先后为准，中断恢复后已确认记录仍在。" />

    <section className="panel verify-toolbar">
      <label className="field circuit-select"><span>关键线路（配主备两路）</span>
        <select data-testid="critical-select" value={circuitId} disabled={!canEdit}
          onChange={event => handle(() => workspace.setCritical(event.target.value))}>
          {circuitItems.map(item => <option key={item.id} value={item.id}>{item.id} · {item.name}（{String(item.values.from)}→{String(item.values.to)}）</option>)}
        </select>
      </label>
      <div className="verify-save-note">
        <strong>本机浏览器留存</strong>
        <p>故障区、主备走线版本、通断记录与上场标记都实时写入当前站点存储；验线中断或刷新后恢复，已确认的记录不会丢。</p>
      </div>
      <div className="verify-role-note">
        <StatusPill tone={canEdit ? 'good' : 'neutral'}>{role === 'reader' ? '访客 · 只读' : role === 'reviewer' ? '复核员 · 可录入与标记' : '录入员 · 可录入与标记'}</StatusPill>
      </div>
    </section>

    <section className={'gate-banner ' + (gate.ready ? 'is-ready' : 'is-blocked')} data-testid="stage-gate" data-ready={gate.ready}>
      <div className="gate-head">
        <div>
          <span className="gate-kicker">彩排上场闸门</span>
          <h2 data-testid="gate-headline">{gate.ready ? '两条现用走线都测通，且无共用故障区' : '上场条件尚未满足'}</h2>
          <p>只有主路、备路两条<strong>现用走线</strong>的最新实测都为「通」，并且两路仍不共用任何故障区时，才标记为可上场。改铺的路须重新测，未动的路沿用实测。</p>
        </div>
        <div className="gate-actions">
          <StatusPill tone={gate.ready ? 'good' : 'warn'} data-testid="stage-pill">{gate.ready ? '可上场' : '暂不可上场'}</StatusPill>
          <Button primary data-testid="mark-stage" disabled={!gate.ready || !canEdit || markValid}
            onClick={() => handle(() => workspace.markReady())}>
            {markValid ? '已标记可上场' : '标记可上场'}
          </Button>
        </div>
      </div>
      <ul className="gate-checks">
        {gate.checks.map(check => <li key={check.id} className={check.ok ? 'gate-check ok' : 'gate-check bad'}
          data-testid={'gate-check-' + check.id} data-ok={check.ok} data-required={check.required}>
          <span className="gate-dot" aria-hidden="true">{check.ok ? '✓' : check.required ? '!' : '·'}</span>
          <div><strong>{check.label}{!check.required && <small className="gate-advisory">（提示项）</small>}</strong><p>{check.detail}</p></div>
        </li>)}
      </ul>
      {latestMark && <p className="gate-mark" data-testid="last-mark">
        最近上场标记：{rowTime(latestMark.at)}（{latestMark.role === 'reviewer' ? '复核员' : '录入员'}）
        {markValid ? ' · 与当前闸门状态一致' : ' · 之后走线、实测或故障区发生变化，旧标记已失效，请重新核对后标记。'}
      </p>}
      {error && <p role="alert" className="feedback">{error}</p>}
    </section>

    <ZonePanel
      board={board}
      items={items}
      canEdit={canEdit}
      onSaveZone={zone => workspace.saveZone(zone)}
      onDeleteZone={id => workspace.deleteZone(id)}
      onAssignTray={(trayId, zoneId) => workspace.setTrayZone(trayId, zoneId)}
    />

    <div className="route-grid">
      {(['primary', 'backup'] as LaneId[]).map(lane => <RouteCard
        key={lane}
        board={board}
        items={items}
        circuitId={circuitId}
        lane={lane}
        canEdit={canEdit}
        onAddReport={(input: ReportInput) => workspace.addReport(input)}
        onRemoveReport={id => workspace.removeReport(id)}
        onRelay={(circuit, laneId, trayIds, reason) => workspace.relay(circuit, laneId, trayIds, reason)}
      />)}
    </div>

    <section className="panel verify-flow-note">
      <h2>验线作业顺序</h2>
      <ol className="inline-list">
        <li>在「故障区与同拆批次」把会同时被拆的线槽归区，确认主备两路不相交。</li>
        <li>核对两张走线卡：主路、备路按实际铺设的线槽顺序与线位占用展示。</li>
        <li>逐条收录通断回报，填写实测时间；乱序回报按实测先后排列，最新一条定结论。</li>
        <li>某路改铺后保存新版本，该路记录清空为待实测（旧记录留痕）；另一路不动，实测继续有效。</li>
        <li>中断刷新后回到本页，已确认记录仍在；闸门全绿后点击「标记可上场」，再到{meta.modules[4]}签发交接。</li>
      </ol>
      <p><Link className="app-link" to="/handoff">转到{meta.modules[4]} →</Link></p>
    </section>
  </main>
}
