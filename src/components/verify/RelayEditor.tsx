import { useState } from 'react'
import { LANE_LABEL, routeLength, trayEdges } from '../../domain/verify'
import type { LaneId } from '../../domain/verify'
import type { Item } from '../../core/types'
import { Button } from '../../library'

type Props = {
  lane: LaneId
  items: Item[]
  initialTrays: string[]
  cableLength: number
  onSubmit: (trayIds: string[], reason: string) => string
  onClose: () => void
}

/**
 * 改铺编辑器：保存即生成新一版走线。
 * 即使选择的线槽与旧路完全相同（绕回旧路），也会产生新的 revisionId，
 * 使该路旧实测不再计入，必须重新验线。
 */
export default function RelayEditor({ lane, items, initialTrays, cableLength, onSubmit, onClose }: Props) {
  const edges = trayEdges(items)
  const edgeMap = new Map(edges.map(edge => [edge.id, edge]))
  const [selected, setSelected] = useState<string[]>([...initialTrays])
  const [pending, setPending] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const total = routeLength(items, selected)
  const overCable = cableLength > 0 && total > cableLength

  function addTray(id: string) {
    if (!id || selected.includes(id)) return
    setSelected(current => [...current, id])
    setPending('')
  }
  function move(index: number, delta: number) {
    const target = index + delta
    if (target < 0 || target >= selected.length) return
    setSelected(current => {
      const next = [...current]
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })
  }
  function submit() {
    const message = onSubmit(selected, reason)
    if (message) setError(message)
    else onClose()
  }

  return <div className="edit-layer" onKeyDown={event => { if (event.key === 'Escape') onClose() }}>
    <section className="edit-sheet relay-sheet" role="dialog" aria-modal="true" aria-labelledby={'relay-title-' + lane} data-testid={'relay-editor-' + lane}>
      <div className="editor-title">
        <h2 id={'relay-title-' + lane}>改铺{LANE_LABEL[lane]}走线</h2>
        <Button onClick={onClose}>关闭</Button>
      </div>
      <p className="relay-rule">保存后生成新的走线版本：{LANE_LABEL[lane]}的旧通断记录只作留痕、不再计入现用结论，必须按新走线重新测量——哪怕新走线绕回旧路。未改铺的另一路继续沿用已确认的实测。</p>
      <div className="form-grid">
        <label className="field"><span>按铺设顺序选择线槽（相邻槽需首尾相接）</span>
          <select data-testid={'relay-add-select-' + lane} value={pending} onChange={event => addTray(event.target.value)}>
            <option value="">选择线槽加入走线…</option>
            {edges.filter(edge => !selected.includes(edge.id)).map(edge => <option key={edge.id} value={edge.id}>{edge.id} · {edge.name}（{edge.from}→{edge.to}，{edge.length}m）</option>)}
          </select>
        </label>
        <ol className="relay-tray-list" data-testid={'relay-order-' + lane}>
          {!selected.length && <li className="muted">还没有线槽，请从上方选择。</li>}
          {selected.map((id, index) => {
            const edge = edgeMap.get(id)
            return <li key={id} className="relay-tray-row">
              <span className="relay-order-no">{index + 1}</span>
              <span className="relay-tray-name"><strong>{edge?.name ?? id}</strong><small>{id}{edge ? ` · ${edge.from} → ${edge.to} · ${edge.length} m · 容量 ${edge.quota}` : ' · 记录已删除'}</small></span>
              <span className="relay-order-buttons">
                <Button className="small-button" aria-label={'上移 ' + (edge?.name ?? id)} onClick={() => move(index, -1)} disabled={index === 0}>↑</Button>
                <Button className="small-button" aria-label={'下移 ' + (edge?.name ?? id)} onClick={() => move(index, 1)} disabled={index === selected.length - 1}>↓</Button>
                <Button className="small-button" aria-label={'移除 ' + (edge?.name ?? id)} onClick={() => setSelected(current => current.filter(value => value !== id))}>移除</Button>
              </span>
            </li>
          })}
        </ol>
        <div className={'relay-length' + (overCable ? ' is-over' : '')} data-testid={'relay-length-' + lane}>
          合计实长 <strong>{total} m</strong>{cableLength > 0 && <> / 线盘可用 <strong>{cableLength} m</strong></>}
          {overCable && <span className="feedback inline-feedback">实长超过线盘可用长度，请核对盘长。</span>}
        </div>
        <label className="field"><span>改铺原因（可选）</span>
          <input data-testid={'relay-reason-' + lane} value={reason} onChange={event => setReason(event.target.value)} placeholder="例如：北通道装台车封闭，主路绕行西通道" />
        </label>
        {error && <p role="alert" className="feedback">{error}</p>}
        <div className="actions action-row">
          <Button primary data-testid={'relay-save-' + lane} onClick={submit}>保存改铺，安排重新测</Button>
          <Button onClick={onClose}>取消</Button>
        </div>
        <small className="muted">提示：不调整线槽直接保存，也会生成新版本并要求重新验线（对应“绕回旧路”）。</small>
      </div>
    </section>
  </div>
}
