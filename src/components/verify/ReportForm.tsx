import { useState } from 'react'
import { LANE_LABEL } from '../../domain/verify'
import type { LaneId } from '../../domain/verify'
import { Button } from '../../library'

export type ReportInput = { circuitId: string; lane: LaneId; pass: boolean; measuredAt: string; tester: string; note: string }

function currentLocalDateTime(): string {
  const now = new Date()
  const shifted = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
  return shifted.toISOString().slice(0, 16)
}

type Props = {
  circuitId: string
  lane: LaneId
  canEdit: boolean
  onSubmit: (input: ReportInput) => string
}

/** 通断回报录入：实测时间单独填写，乱序回报在列表中按它排序。 */
export default function ReportForm({ circuitId, lane, canEdit, onSubmit }: Props) {
  const [pass, setPass] = useState('pass')
  const [measuredAt, setMeasuredAt] = useState(currentLocalDateTime())
  const [tester, setTester] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')

  function submit(event: React.FormEvent) {
    event.preventDefault()
    const message = onSubmit({ circuitId, lane, pass: pass === 'pass', measuredAt, tester, note })
    if (message) {
      setError(message)
      return
    }
    setError('')
    setNote('')
    setTester('')
    setMeasuredAt(currentLocalDateTime())
    setPass('pass')
  }

  if (!canEdit) return <p className="muted report-readonly">当前身份为访客，仅可查看通断记录。</p>

  return <form className="report-form" noValidate onSubmit={submit}>
    <div className="report-form-grid">
      <label className="field"><span>通断结果</span>
        <select data-testid={'report-result-' + lane} value={pass} onChange={event => setPass(event.target.value)}>
          <option value="pass">通（导通）</option>
          <option value="fail">断（不通）</option>
        </select>
      </label>
      <label className="field"><span>实测时间（决定实测先后）</span>
        <input type="datetime-local" data-testid={'report-time-' + lane} value={measuredAt} onChange={event => setMeasuredAt(event.target.value)} />
      </label>
      <label className="field"><span>实测人</span>
        <input data-testid={'report-tester-' + lane} value={tester} onChange={event => setTester(event.target.value)} placeholder="验线员姓名" />
      </label>
      <label className="field"><span>备注</span>
        <input data-testid={'report-note-' + lane} value={note} onChange={event => setNote(event.target.value)} placeholder="如：台口端复测正常" />
      </label>
    </div>
    <div className="actions action-row">
      <Button type="submit" primary data-testid={'report-submit-' + lane}>收录{LANE_LABEL[lane]}通断记录</Button>
      {error && <p role="alert" className="feedback">{error}</p>}
    </div>
  </form>
}
