import { useState } from 'react'
import { zoneOfTray } from '../../domain/verify'
import type { FaultZone, VerifyBoard } from '../../domain/verify'
import type { Item } from '../../core/types'
import { Button, StatusPill } from '../../library'

type EditorProps = {
  zone: FaultZone | null
  items: Item[]
  onSave: (zone: { id?: string; name: string; note: string; trayIds: string[] }) => string
  onClose: () => void
}

function ZoneEditor({ zone, items, onSave, onClose }: EditorProps) {
  const trays = items.filter(item => String(item.values.type ?? '') === '线槽')
  const [name, setName] = useState(zone?.name ?? '')
  const [note, setNote] = useState(zone?.note ?? '')
  const [trayIds, setTrayIds] = useState<string[]>(zone?.trayIds ?? [])
  const [error, setError] = useState('')
  function toggle(id: string) {
    setTrayIds(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id])
  }
  function submit() {
    const message = onSave({ id: zone?.id, name, note, trayIds })
    if (message) setError(message)
    else onClose()
  }
  return <div className="edit-layer" onKeyDown={event => { if (event.key === 'Escape') onClose() }}>
    <section className="edit-sheet" role="dialog" aria-modal="true" aria-labelledby="zone-editor-heading" data-testid="zone-editor">
      <div className="editor-title"><h2 id="zone-editor-heading">{zone ? '编辑故障区' : '新建故障区'}</h2><Button onClick={onClose}>关闭</Button></div>
      <p className="muted">把“会同时被拆”的线槽放进同一故障区；主路与备路不得经过同一个故障区。一条线槽只归一个区。</p>
      <form className="form-grid" noValidate onSubmit={event => { event.preventDefault(); submit() }}>
        <label className="field"><span>故障区名称</span>
          <input data-testid="zone-name-input" value={name} onChange={event => setName(event.target.value)} placeholder="例如：北通道同步拆除区" />
        </label>
        <label className="field"><span>同拆说明</span>
          <textarea rows={2} data-testid="zone-note-input" value={note} onChange={event => setNote(event.target.value)} placeholder="什么批次、什么条件下会同时拆除这些线槽" />
        </label>
        <fieldset className="checklist zone-checklist"><legend>归入本区的线槽（同拆批次）</legend>
          {trays.map(tray => <label key={tray.id}>
            <input type="checkbox" data-testid={'zone-tray-check-' + tray.id} checked={trayIds.includes(tray.id)} onChange={() => toggle(tray.id)} />
            {tray.id} · {tray.name}
          </label>)}
        </fieldset>
        {error && <p role="alert" className="feedback">{error}</p>}
        <div className="actions action-row"><Button type="submit" primary data-testid="zone-save">保存故障区</Button><Button onClick={onClose}>取消</Button></div>
      </form>
    </section>
  </div>
}

type Props = {
  board: VerifyBoard
  items: Item[]
  canEdit: boolean
  onSaveZone: (zone: { id?: string; name: string; note: string; trayIds: string[] }) => string
  onDeleteZone: (id: string) => string
  onAssignTray: (trayId: string, zoneId: string) => string
}

export default function ZonePanel({ board, items, canEdit, onSaveZone, onDeleteZone, onAssignTray }: Props) {
  const trays = items.filter(item => String(item.values.type ?? '') === '线槽')
  const [editing, setEditing] = useState<FaultZone | null | 'new'>(null)
  const [error, setError] = useState('')

  return <section className="panel zone-panel" data-testid="zone-panel">
    <div className="section-title-row">
      <div><h2>故障区与同拆批次</h2><p>会同时被拆的线槽归到同一故障区；两路不共用故障区，各自占用所经线槽的线位。</p></div>
      {canEdit && <Button primary data-testid="zone-new" onClick={() => setEditing('new')}>新建故障区</Button>}
    </div>

    <div className="zone-grid">
      {board.zones.map(zone => <article key={zone.id} className="zone-card" data-testid={'zone-card-' + zone.id}>
        <header><h3>{zone.name}</h3><span className="zone-id">{zone.id}</span></header>
        <p>{zone.note || '暂无同拆说明。'}</p>
        <ul className="zone-tray-chips">
          {zone.trayIds.length ? zone.trayIds.map(id => {
            const tray = items.find(item => item.id === id)
            return <li key={id}><span className="zone-tray-chip">{tray?.name ?? id}<small>{id}</small></span></li>
          }) : <li className="muted">空区（尚未归入线槽）</li>}
        </ul>
        {canEdit && <div className="actions zone-card-actions">
          <Button className="small-button" data-testid={'zone-edit-' + zone.id} onClick={() => setEditing(zone)}>编辑</Button>
          <Button className="small-button" data-testid={'zone-delete-' + zone.id} onClick={() => { const message = onDeleteZone(zone.id); if (message) setError(message) }}>删除区</Button>
        </div>}
      </article>)}
      {!board.zones.length && <div className="empty">还没有故障区。请把会同时被拆的线槽归区。</div>}
    </div>

    <h3 className="assign-title">按线槽指定故障区</h3>
    <div className="table-scroll">
      <table aria-label="线槽故障区归属">
        <thead><tr><th scope="col">线槽</th><th scope="col">端点</th><th scope="col">容量</th><th scope="col">故障区</th></tr></thead>
        <tbody>
          {trays.map(tray => {
            const zone = zoneOfTray(board.zones, tray.id)
            return <tr key={tray.id}>
              <th scope="row">{tray.name}<small className="muted"> {tray.id}</small></th>
              <td>{String(tray.values.from)} → {String(tray.values.to)}</td>
              <td>{String(tray.values.quota)} 线位</td>
              <td>
                <select
                  aria-label={tray.name + ' 的故障区'}
                  data-testid={'tray-zone-select-' + tray.id}
                  value={zone?.id ?? ''}
                  disabled={!canEdit}
                  onChange={event => { const message = onAssignTray(tray.id, event.target.value); if (message) setError(message) }}
                >
                  <option value="">未分区</option>
                  {board.zones.map(item => <option key={item.id} value={item.id}>{item.name}（{item.id}）</option>)}
                </select>
              </td>
            </tr>
          })}
        </tbody>
      </table>
    </div>
    {error && <p role="alert" className="feedback">{error}</p>}
    {!canEdit && <p className="muted">访客只读，故障区归属不可修改。</p>}
    <p className="order-note">判定规则：主路与备路经过的故障区集合必须不相交；若把某条共因线槽改到同一区，闸门会立即转为不可上场。</p>
    {editing && <ZoneEditor
      zone={editing === 'new' ? null : editing}
      items={items}
      onSave={onSaveZone}
      onClose={() => setEditing(null)}
    />}
    {!canEdit && <StatusPill tone="neutral">只读身份</StatusPill>}
  </section>
}
