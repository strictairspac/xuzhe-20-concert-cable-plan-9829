import { fields, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import {
  assessBoard,
  createSeedVerify,
  currentRevision,
  isCircuitItem,
  nextRevisionNo,
  validateRouteTrays,
} from '../domain/verify'
import type { ContinuityReport, FaultZone, LaneId } from '../domain/verify'
import { readState, writeState } from './storage'
import { createSnapshot } from './snapshots'
import { validateFields } from './validation'
import type { Item, Parameters, Role, State } from './types'

export function createWorkspace() {
  let current: State = readState() ?? {
    items: structuredClone(seedRecords),
    runs: [],
    handoffs: [],
    role: 'operator',
    verify: createSeedVerify(),
  }
  const observers = new Set<() => void>()

  function commit(next: State) {
    const error = writeState(next)
    if (!error) {
      current = next
      for (const refresh of observers) refresh()
    }
    return error
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    role(role: Role) { return commit({ ...current, role }) },
    save(source: Item) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values } }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      if (!item.id) return commit({ ...current, items: [...current.items, { ...item, id: crypto.randomUUID() }] })
      return commit({ ...current, items: current.items.map(existing => existing.id === item.id ? item : existing) })
    },
    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      return commit({ ...current, items: current.items.filter(item => item.id !== id) })
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const items = current.items.filter(item => selected.includes(item.id))
      if (!items.length) return '请至少选择一条记录。'
      const error = validateFields(controls, parameters)
      if (error) return error
      try {
        const run = createSnapshot(items, parameters, scenario)
        return commit({ ...current, runs: [run, ...current.runs] })
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发。'
      if (!note.trim()) return '请填写交接说明。'
      if (!current.runs.some(run => run.id === runId)) return '这份演算记录已经不存在。'
      if (current.handoffs.some(handoff => handoff.runId === runId)) return '这份记录已签发。'
      const handoffs = [{ runId, at: new Date().toISOString(), note: note.trim() }, ...current.handoffs]
      return commit({ ...current, handoffs })
    },
    setCritical(circuitId: string) {
      if (current.role === 'reader') return '访客仅可查看验线结论。'
      if (!current.items.some(item => item.id === circuitId && isCircuitItem(item))) return '请选择一条有效的信号线路作为关键线路。'
      if (current.verify.criticalId === circuitId) return ''
      return commit({ ...current, verify: { ...current.verify, criticalId: circuitId } })
    },
    saveZone(zone: { id?: string; name: string; note: string; trayIds: string[] }) {
      if (current.role === 'reader') return '访客仅可查看验线结论。'
      const name = zone.name.trim()
      if (!name) return '请填写故障区名称。'
      const trayIds = [...new Set(zone.trayIds.map(id => id.trim()).filter(Boolean))]
      const known = new Set(current.items.filter(item => item.group === '线槽' || String(item.values.type) === '线槽').map(item => item.id))
      if (trayIds.some(id => !known.has(id))) return '故障区里包含已不存在的线槽，请重新选择。'
      const id = zone.id && current.verify.zones.some(existing => existing.id === zone.id) ? zone.id : 'Z-' + crypto.randomUUID().slice(0, 8)
      const saved: FaultZone = { id, name, note: zone.note.trim(), trayIds }
      // 一条线槽只归一个故障区：把本次选中的线槽从其它区移出。
      const zones = current.verify.zones
        .filter(existing => existing.id !== id)
        .map(existing => ({ ...existing, trayIds: existing.trayIds.filter(trayId => !trayIds.includes(trayId)) }))
      zones.push(saved)
      return commit({ ...current, verify: { ...current.verify, zones } })
    },
    deleteZone(id: string) {
      if (current.role === 'reader') return '访客仅可查看验线结论。'
      return commit({ ...current, verify: { ...current.verify, zones: current.verify.zones.filter(zone => zone.id !== id) } })
    },
    setTrayZone(trayId: string, zoneId: string) {
      if (current.role === 'reader') return '访客仅可查看验线结论。'
      const zones = current.verify.zones.map(zone => ({
        ...zone,
        trayIds: zone.trayIds.filter(id => id !== trayId),
      }))
      if (zoneId) {
        const target = zones.find(zone => zone.id === zoneId)
        if (!target) return '故障区已经不存在，请刷新后重试。'
        target.trayIds = [...target.trayIds, trayId]
      }
      return commit({ ...current, verify: { ...current.verify, zones } })
    },
    relay(circuitId: string, lane: LaneId, trayIds: string[], reason: string) {
      if (current.role === 'reader') return '访客仅可查看验线结论。'
      if (!current.items.some(item => item.id === circuitId && isCircuitItem(item))) return '关键线路记录已不存在，请改选关键线路。'
      const error = validateRouteTrays(current.items, trayIds)
      if (error) return error
      const board = current.verify
      const revision = {
        id: crypto.randomUUID(),
        circuitId,
        lane,
        no: nextRevisionNo(board, circuitId, lane),
        trayIds: [...trayIds],
        laidAt: new Date().toISOString(),
        reason: reason.trim(),
      }
      // 只新增走线版本：旧实测记录保留留痕，但 laneStatus 只认当前版本，
      // 因此改铺的这一路必须重新测；未改铺的另一路版本不变，实测继续沿用。
      return commit({ ...current, verify: { ...board, revisions: [...board.revisions, revision] } })
    },
    addReport(input: { circuitId: string; lane: LaneId; pass: boolean; measuredAt: string; tester?: string; note?: string }) {
      if (current.role === 'reader') return '访客仅可查看验线结论。'
      const board = current.verify
      if (!current.items.some(item => item.id === input.circuitId && isCircuitItem(item))) return '关键线路记录不存在。'
      const revision = currentRevision(board, input.circuitId, input.lane)
      if (!revision) return '该路还没有现用走线，请先铺设或改铺后再收通断记录。'
      const measured = new Date(input.measuredAt)
      if (Number.isNaN(measured.getTime())) return '请填写有效的实测时间。'
      const report: ContinuityReport = {
        id: crypto.randomUUID(),
        circuitId: input.circuitId,
        lane: input.lane,
        revisionId: revision.id,
        measuredAt: measured.toISOString(),
        receivedAt: new Date().toISOString(),
        pass: input.pass === true,
        tester: (input.tester ?? '').trim(),
        note: (input.note ?? '').trim(),
      }
      return commit({ ...current, verify: { ...board, reports: [...board.reports, report] } })
    },
    removeReport(id: string) {
      if (current.role === 'reader') return '访客仅可查看验线结论。'
      return commit({ ...current, verify: { ...current.verify, reports: current.verify.reports.filter(report => report.id !== id) } })
    },
    markReady() {
      if (current.role === 'reader') return '访客仅可查看验线结论。'
      const assessment = assessBoard(current.verify, current.items)
      if (!assessment.ready) return '两条现用走线都测通且无共用故障区后，才能标记可上场。'
      const mark = { id: crypto.randomUUID(), at: new Date().toISOString(), role: current.role, signature: assessment.signature }
      return commit({ ...current, verify: { ...current.verify, marks: [mark, ...current.verify.marks] } })
    },
  }
}

export const workspace = createWorkspace()
