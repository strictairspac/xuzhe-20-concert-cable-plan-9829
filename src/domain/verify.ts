import type { Item, Role } from '../core/types'

/**
 * 彩排前关键线路的主备双路验线规则。
 *
 * - 线槽按“会同时被拆”的批次归入故障区；主路、备路不得落在同一故障区。
 * - 每一路是一条按实际铺设顺序记录的线槽序列，每次改铺生成新的走线版本。
 * - 通断回报可能乱序到达，展示与闸门一律以实测时间（实测先后）为准。
 * - 只有“两条现用走线都测通”且“仍无共用故障区”时，才允许标记可上场。
 */

export type LaneId = 'primary' | 'backup'

export const LANE_IDS: LaneId[] = ['primary', 'backup']

export const LANE_LABEL: Record<LaneId, string> = {
  primary: '主路',
  backup: '备路',
}

export const LANE_HINT: Record<LaneId, string> = {
  primary: '关键线路的主用走线，按实际铺设顺序收线。',
  backup: '关键线路的冗余走线，与主路分属不同故障区。',
}

/** 故障区：同一拆除批次（如装台车进出、同批撤场）的线槽归为一区。 */
export interface FaultZone {
  id: string
  name: string
  /** 归到本区的线槽记录 id（Item.id，记录类型为“线槽”）。 */
  trayIds: string[]
  note: string
}

/** 一版“现用走线”：改铺即新建版本，即使绕回旧路也不复用旧版本。 */
export interface RouteRevision {
  id: string
  circuitId: string
  lane: LaneId
  /** 同一线路、同一路别内递增的版本号。 */
  no: number
  /** 实际经过的线槽 id，按铺设先后排列（相邻线槽首尾相接）。 */
  trayIds: string[]
  laidAt: string
  reason: string
}

/** 一条通断实测回报，挂在某一版走线之下。 */
export interface ContinuityReport {
  id: string
  circuitId: string
  lane: LaneId
  /** 回报针对的走线版本；改铺后旧版本的记录不再计入现用走线。 */
  revisionId: string
  /** 实测发生时间（ISO）；乱序回报时以此确定实测先后。 */
  measuredAt: string
  /** 回报录入/到达时间（ISO），仅用于留痕。 */
  receivedAt: string
  /** true = 通，false = 断。 */
  pass: boolean
  tester: string
  note: string
}

/** 一次“标记可上场”的留痕；签名对应标记时刻的闸门状态。 */
export interface StageMark {
  id: string
  at: string
  role: Role
  signature: string
}

export interface VerifyBoard {
  /** 当前配置主备两路的关键线路（线路记录 id）。 */
  criticalId: string
  zones: FaultZone[]
  revisions: RouteRevision[]
  reports: ContinuityReport[]
  marks: StageMark[]
}

const SEED_ZONES: FaultZone[] = [
  {
    id: 'Z1',
    name: '北侧同拆区',
    trayIds: ['C1', 'C4'],
    note: '16 时装台车经北通道进出，FOH—北角（C1）与北角—台口（C4）同批拆除。',
  },
  {
    id: 'Z2',
    name: '西侧同拆区',
    trayIds: ['C2', 'C5'],
    note: '西转角场边槽（C2，仅一个空线位）与舞台右面槽（C5）随西侧撤场同批拆。',
  },
  {
    id: 'Z3',
    name: '横跨通道区',
    trayIds: ['C3'],
    note: '北角—西角横跨槽（C3）临时跨过推箱通道，随通道封挡一并拆除。',
  },
  {
    id: 'Z4',
    name: '台口字幕区',
    trayIds: ['C6'],
    note: '台口—字幕位线槽（C6）靠后挡板，随字幕工位同批撤场。',
  },
]

const SEED_REVISIONS: RouteRevision[] = [
  {
    id: 'RV-P1-P-1',
    circuitId: 'P1',
    lane: 'primary',
    no: 1,
    trayIds: ['C1', 'C4'],
    laidAt: '2026-12-03T15:08:00+08:00',
    reason: '彩排前按北通道加权最短路径铺设主路。',
  },
  {
    id: 'RV-P1-B-1',
    circuitId: 'P1',
    lane: 'backup',
    no: 1,
    trayIds: ['C2', 'C5'],
    laidAt: '2026-12-03T15:16:00+08:00',
    reason: '经西侧场边铺设备路，占用 C2 唯一剩余线位，与主路分属 Z1/Z2。',
  },
]

export function createSeedVerify(): VerifyBoard {
  return {
    criticalId: 'P1',
    zones: SEED_ZONES.map(zone => ({ ...zone, trayIds: [...zone.trayIds] })),
    revisions: SEED_REVISIONS.map(rev => ({ ...rev, trayIds: [...rev.trayIds] })),
    reports: [],
    marks: [],
  }
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : value === null || value === undefined ? '' : String(value)
}

function sanitizeZone(raw: unknown): FaultZone | null {
  if (!raw || typeof raw !== 'object') return null
  const data = raw as Record<string, unknown>
  const id = asString(data.id).trim()
  const name = asString(data.name).trim()
  if (!id || !name) return null
  const trayIds = Array.isArray(data.trayIds)
    ? [...new Set(data.trayIds.map(asString).map(v => v.trim()).filter(Boolean))]
    : []
  return { id, name, trayIds, note: asString(data.note) }
}

function sanitizeRevision(raw: unknown): RouteRevision | null {
  if (!raw || typeof raw !== 'object') return null
  const data = raw as Record<string, unknown>
  const id = asString(data.id).trim()
  const circuitId = asString(data.circuitId).trim()
  const lane = asString(data.lane) as LaneId
  if (!id || !circuitId || (lane !== 'primary' && lane !== 'backup')) return null
  const trayIds = Array.isArray(data.trayIds)
    ? data.trayIds.map(asString).map(v => v.trim()).filter(Boolean)
    : []
  return {
    id,
    circuitId,
    lane,
    no: Number.isFinite(Number(data.no)) ? Math.max(1, Math.floor(Number(data.no))) : 1,
    trayIds,
    laidAt: asString(data.laidAt),
    reason: asString(data.reason),
  }
}

function sanitizeReport(raw: unknown): ContinuityReport | null {
  if (!raw || typeof raw !== 'object') return null
  const data = raw as Record<string, unknown>
  const id = asString(data.id).trim()
  const circuitId = asString(data.circuitId).trim()
  const lane = asString(data.lane) as LaneId
  const revisionId = asString(data.revisionId).trim()
  if (!id || !circuitId || !revisionId || (lane !== 'primary' && lane !== 'backup')) return null
  return {
    id,
    circuitId,
    lane,
    revisionId,
    measuredAt: asString(data.measuredAt),
    receivedAt: asString(data.receivedAt),
    pass: data.pass === true,
    tester: asString(data.tester),
    note: asString(data.note),
  }
}

function sanitizeMark(raw: unknown): StageMark | null {
  if (!raw || typeof raw !== 'object') return null
  const data = raw as Record<string, unknown>
  const id = asString(data.id).trim()
  const at = asString(data.at)
  if (!id || !at) return null
  return { id, at, role: data.role === 'reviewer' || data.role === 'reader' ? data.role : 'operator', signature: asString(data.signature) }
}

/** 宽容地恢复浏览器里的验线状态；缺字段或旧版本数据回落到样例骨架。 */
export function normalizeVerify(raw: unknown): VerifyBoard {
  const seed = createSeedVerify()
  if (!raw || typeof raw !== 'object') return seed
  const data = raw as Record<string, unknown>
  const zones = Array.isArray(data.zones) ? data.zones.map(sanitizeZone).filter((z): z is FaultZone => z !== null) : seed.zones
  const revisions = Array.isArray(data.revisions)
    ? data.revisions.map(sanitizeRevision).filter((r): r is RouteRevision => r !== null)
    : seed.revisions
  const reports = Array.isArray(data.reports)
    ? data.reports.map(sanitizeReport).filter((r): r is ContinuityReport => r !== null)
    : []
  const marks = Array.isArray(data.marks) ? data.marks.map(sanitizeMark).filter((m): m is StageMark => m !== null) : []
  const criticalId = asString(data.criticalId).trim() || seed.criticalId
  return { criticalId, zones, revisions, reports, marks }
}

export interface TrayEdge {
  id: string
  name: string
  from: string
  to: string
  length: number
  quota: number
}

export function isTrayItem(item: Item): boolean {
  return String(item.values.type ?? '') === '线槽'
}

export function isCircuitItem(item: Item): boolean {
  return String(item.values.type ?? '') === '线路'
}

export function trayEdges(items: Item[]): TrayEdge[] {
  return items.filter(isTrayItem).map(item => ({
    id: item.id,
    name: item.name,
    from: String(item.values.from ?? '').trim(),
    to: String(item.values.to ?? '').trim(),
    length: Number(item.values.length) || 0,
    quota: Math.floor(Number(item.values.quota)) || 0,
  }))
}

export function trayEdgeMap(items: Item[]): Map<string, TrayEdge> {
  return new Map(trayEdges(items).map(edge => [edge.id, edge]))
}

export function trayName(items: Item[], trayId: string): string {
  return items.find(item => item.id === trayId)?.name ?? trayId
}

function shareEndpoint(a: TrayEdge, b: TrayEdge): boolean {
  return Boolean(a.from && (a.from === b.from || a.from === b.to) || a.to && (a.to === b.from || a.to === b.to))
}

/** 改铺走线的顺序校验：线槽必须存在且相邻槽首尾相接。 */
export function validateRouteTrays(items: Item[], trayIds: string[]): string {
  if (!trayIds.length) return '请至少选择一条线槽作为现用走线。'
  const edges = trayEdgeMap(items)
  for (const id of trayIds) {
    if (!edges.has(id)) return '所选线槽「' + id + '」已不存在，请重新选择。'
  }
  for (let i = 1; i < trayIds.length; i += 1) {
    const previous = edges.get(trayIds[i - 1])!
    const current = edges.get(trayIds[i])!
    if (!shareEndpoint(previous, current)) {
      return '走线顺序不连续：「' + previous.name + '」与「' + current.name + '」没有共同端口。'
    }
  }
  return ''
}

export function routeLength(items: Item[], trayIds: string[]): number {
  const edges = trayEdgeMap(items)
  return trayIds.reduce((sum, id) => sum + (edges.get(id)?.length ?? 0), 0)
}

/** 线路记录上的线盘可用长度（“实长 / 线盘长”字段）。 */
export function cableLength(items: Item[], circuitId: string): number {
  const circuit = items.find(item => item.id === circuitId && isCircuitItem(item))
  return Number(circuit?.values.length) || 0
}

/** 线槽 → 故障区的归属；一条线槽至多归入一个故障区。 */
export function zoneOfTray(zones: FaultZone[], trayId: string): FaultZone | undefined {
  return zones.find(zone => zone.trayIds.includes(trayId))
}

/** 一条走线经过的故障区（按首次经过顺序去重）。 */
export function zonesUsedByRoute(zones: FaultZone[], trayIds: string[]): FaultZone[] {
  const used: FaultZone[] = []
  const seen = new Set<string>()
  for (const trayId of trayIds) {
    const zone = zoneOfTray(zones, trayId)
    if (zone && !seen.has(zone.id)) {
      seen.add(zone.id)
      used.push(zone)
    }
  }
  return used
}

/** 两路共同落入的故障区；空数组表示满足“不共用故障区”。 */
export function sharedFaultZones(zones: FaultZone[], primaryTrays: string[], backupTrays: string[]): FaultZone[] {
  const backupZoneIds = new Set(zonesUsedByRoute(zones, backupTrays).map(zone => zone.id))
  return zonesUsedByRoute(zones, primaryTrays).filter(zone => backupZoneIds.has(zone.id))
}

export function currentRevision(board: VerifyBoard, circuitId: string, lane: LaneId): RouteRevision | undefined {
  return board.revisions
    .filter(rev => rev.circuitId === circuitId && rev.lane === lane)
    .sort((a, b) => b.no - a.no || b.laidAt.localeCompare(a.laidAt) || b.id.localeCompare(a.id))[0]
}

export function nextRevisionNo(board: VerifyBoard, circuitId: string, lane: LaneId): number {
  return board.revisions.filter(rev => rev.circuitId === circuitId && rev.lane === lane).reduce((max, rev) => Math.max(max, rev.no), 0) + 1
}

/** 实测先后排序：以实测时间为准，时间相同时按回报到达、id 兜底，保证稳定。 */
export function orderedReports(reports: ContinuityReport[]): ContinuityReport[] {
  const measuredMs = (report: ContinuityReport) => {
    const time = Date.parse(report.measuredAt)
    return Number.isFinite(time) ? time : Date.parse(report.receivedAt) || 0
  }
  return [...reports].sort((a, b) =>
    measuredMs(a) - measuredMs(b)
    || a.receivedAt.localeCompare(b.receivedAt)
    || a.id.localeCompare(b.id),
  )
}

export type LaneState = 'unlaid' | 'pending' | 'passed' | 'failed'

export interface LaneStatus {
  lane: LaneId
  revision?: RouteRevision
  state: LaneState
  /** 仅针对当前版本、按实测先后排好的记录。 */
  ordered: ContinuityReport[]
  /** 实测顺序中最后一条（最新一次实测结论）。 */
  latest?: ContinuityReport
}

export function laneStatus(board: VerifyBoard, circuitId: string, lane: LaneId): LaneStatus {
  const revision = currentRevision(board, circuitId, lane)
  if (!revision) return { lane, state: 'unlaid', ordered: [] }
  const ordered = orderedReports(board.reports.filter(report => report.revisionId === revision.id))
  if (!ordered.length) return { lane, revision, state: 'pending', ordered }
  const latest = ordered[ordered.length - 1]
  return { lane, revision, ordered, latest, state: latest.pass ? 'passed' : 'failed' }
}

/** 属于该路但挂在旧版本上的记录：改铺后留痕，不再计入现用结论。 */
export function staleReports(board: VerifyBoard, circuitId: string, lane: LaneId): ContinuityReport[] {
  const currentId = currentRevision(board, circuitId, lane)?.id
  return orderedReports(board.reports.filter(report =>
    report.circuitId === circuitId && report.lane === lane && report.revisionId !== currentId,
  ))
}

export interface SlotOccupancy {
  trayId: string
  trayName: string
  quota: number
  used: number
  occupants: { lane: LaneId; circuitId: string }[]
  overCapacity: boolean
}

/** 两条现用走线对所经线槽线位的占用核对（每路每槽占一根线位）。 */
export function slotOccupancy(board: VerifyBoard, circuitId: string, items: Item[]): SlotOccupancy[] {
  const edges = trayEdgeMap(items)
  const rows = new Map<string, SlotOccupancy>()
  for (const lane of LANE_IDS) {
    const revision = currentRevision(board, circuitId, lane)
    if (!revision) continue
    for (const trayId of revision.trayIds) {
      let row = rows.get(trayId)
      if (!row) {
        const edge = edges.get(trayId)
        row = { trayId, trayName: edge?.name ?? trayId, quota: edge?.quota ?? 0, used: 0, occupants: [], overCapacity: false }
        rows.set(trayId, row)
      }
      row.used += 1
      row.occupants.push({ lane, circuitId })
    }
  }
  for (const row of rows.values()) {
    row.overCapacity = row.quota > 0 ? row.used > row.quota : row.used > 0
  }
  return [...rows.values()].sort((a, b) => a.trayId.localeCompare(b.trayId))
}

export interface GateCheck {
  id: string
  label: string
  ok: boolean
  detail: string
  tone: 'good' | 'warn' | 'neutral'
  /** 闸门硬条件；false 仅为提示（如线位容量），不参与可上场判定。 */
  required: boolean
}

export interface Readiness {
  circuitId: string
  primary: LaneStatus
  backup: LaneStatus
  sharedZones: FaultZone[]
  slots: SlotOccupancy[]
  checks: GateCheck[]
  ready: boolean
  /** 闸门状态签名，用于判断已做的“可上场”标记是否仍然有效。 */
  signature: string
}

function laneCheck(label: string, status: LaneStatus, laidDetail: (rev: RouteRevision) => string): GateCheck {
  if (!status.revision) {
    return { id: 'lane-' + status.lane + '-laid', label, ok: false, detail: '还没有现用走线，先按实际铺设配置' + LANE_LABEL[status.lane] + '。', tone: 'warn', required: true }
  }
  if (status.state === 'pending') {
    return { id: 'lane-' + status.lane + '-pass', label, ok: false, detail: laidDetail(status.revision) + '，但还没有通断实测记录。', tone: 'warn', required: true }
  }
  if (status.state === 'failed' && status.latest) {
    return {
      id: 'lane-' + status.lane + '-pass', label, ok: false,
      detail: laidDetail(status.revision) + '；按实测先后最新一条为「断」（' + (status.latest.note || status.latest.tester || '未填实测人') + '），需改测或改铺。',
      tone: 'warn', required: true,
    }
  }
  return {
    id: 'lane-' + status.lane + '-pass', label, ok: true,
    detail: laidDetail(status.revision) + '；最新实测「通」' + (status.latest ? '（' + new Date(status.latest.measuredAt).toLocaleString('zh-CN') + '）' : '') + '。',
    tone: 'good', required: true,
  }
}

export function readinessSignature(board: VerifyBoard): string {
  const circuitId = board.criticalId
  const primary = currentRevision(board, circuitId, 'primary')
  const backup = currentRevision(board, circuitId, 'backup')
  const primaryLatest = primary ? laneStatus(board, circuitId, 'primary').latest?.id ?? 'none' : 'none'
  const backupLatest = backup ? laneStatus(board, circuitId, 'backup').latest?.id ?? 'none' : 'none'
  const shared = primary && backup
    ? sharedFaultZones(board.zones, primary.trayIds, backup.trayIds).map(zone => zone.id).join(',')
    : 'missing-route'
  return [circuitId, primary?.id ?? '-', backup?.id ?? '-', primaryLatest, backupLatest, shared].join('|')
}

/** 总闸门：两条现用走线都测通，且仍无共用故障区。 */
export function assessBoard(board: VerifyBoard, items: Item[]): Readiness {
  const circuitId = board.criticalId
  const primary = laneStatus(board, circuitId, 'primary')
  const backup = laneStatus(board, circuitId, 'backup')
  const sharedZones = primary.revision && backup.revision
    ? sharedFaultZones(board.zones, primary.revision.trayIds, backup.revision.trayIds)
    : []
  const slots = slotOccupancy(board, circuitId, items)

  const pathDetail = (rev: RouteRevision) =>
    LANE_LABEL[rev.lane] + ' v' + rev.no + ' 走线 ' + rev.trayIds.map(id => trayName(items, id)).join(' → ')

  const checks: GateCheck[] = [
    {
      id: 'primary-laid', label: '主路现用走线', required: true,
      ok: Boolean(primary.revision && primary.revision.trayIds.length),
      detail: primary.revision ? pathDetail(primary.revision) : '主路尚未铺设。',
      tone: primary.revision ? 'good' : 'warn',
    },
    {
      id: 'backup-laid', label: '备路现用走线', required: true,
      ok: Boolean(backup.revision && backup.revision.trayIds.length),
      detail: backup.revision ? pathDetail(backup.revision) : '备路尚未铺设。',
      tone: backup.revision ? 'good' : 'warn',
    },
    laneCheck('主路通断实测', primary, pathDetail),
    laneCheck('备路通断实测', backup, pathDetail),
    {
      id: 'zone-separation', label: '主备故障区隔离', required: true,
      ok: sharedZones.length === 0 && Boolean(primary.revision && backup.revision),
      detail: sharedZones.length
        ? '两路共用故障区：' + sharedZones.map(zone => zone.name + '（' + zone.trayIds.map(id => trayName(items, id)).join('、') + '）').join('；') + '，同批拆除会同时切断两路。'
        : '主路与备路所经线槽分属不同故障区，无同拆共因。',
      tone: sharedZones.length ? 'warn' : 'good',
    },
    {
      id: 'slot-capacity', label: '线槽线位核对', required: false,
      ok: slots.every(row => !row.overCapacity),
      detail: slots.length
        ? slots.map(row => row.trayName + ' 占 ' + row.used + '/' + (row.quota || '?') + ' 线位' + (row.overCapacity ? '（超容量）' : '')).join('；')
        : '两条现用走线尚未配置，暂无占槽。',
      tone: slots.some(row => row.overCapacity) ? 'warn' : 'neutral',
    },
  ]

  return {
    circuitId,
    primary,
    backup,
    sharedZones,
    slots,
    checks,
    ready: checks.filter(check => check.required).every(check => check.ok),
    signature: readinessSignature(board),
  }
}
