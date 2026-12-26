import React, { useEffect, useState } from 'react'
import { AlertTriangle, RefreshCw, Zap } from 'lucide-react'
import { opsApi } from '../api'
import type { DisruptionEvent, Instructor, Vehicle } from '../types'
import { Alert, Badge, Button, Card, Spinner } from '../../../shared/ui'

export const DisruptionsPage: React.FC = () => {
  const [demoDate, setDemoDate] = useState('')
  const [vehicles, setVehicles] = useState<Vehicle[]>([])
  const [instructors, setInstructors] = useState<Instructor[]>([])
  const [events, setEvents] = useState<DisruptionEvent[]>([])
  const [disruptionType, setDisruptionType] = useState<'vehicle_breakdown' | 'instructor_sick'>('vehicle_breakdown')
  const [targetId, setTargetId] = useState('V07')
  const [reason, setReason] = useState('Car 7 will not start at 06:15 AM')
  const [lastResult, setLastResult] = useState<DisruptionEvent | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      const [meta, veh, ins, ev] = await Promise.all([
        opsApi.getMeta(),
        opsApi.listVehicles(),
        opsApi.listInstructors(),
        opsApi.listDisruptions(),
      ])
      setDemoDate(meta.demoDate)
      setVehicles(veh)
      setInstructors(ins)
      setEvents(ev)
      const availVeh = veh.filter((v) => v.status !== 'breakdown' && v.status !== 'under_maintenance' && v.status !== 'inactive')
      if (disruptionType === 'vehicle_breakdown' && !availVeh.some((v) => v.id === targetId)) {
        setTargetId(availVeh[0]?.id || '')
      }
    } catch (err: any) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  const runDisruption = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    try {
      const res = await opsApi.triggerDisruption({
        disruptionType,
        targetId,
        start: `${demoDate}T06:00:00+05:30`,
        end: `${demoDate}T12:00:00+05:30`,
        reason,
      })
      setLastResult(res)
      await load()
    } catch (err: any) {
      setError(err.message)
    }
  }

  if (loading) return <Spinner label="Loading disruption center..." />

  const availableForBreakdown = vehicles.filter(
    (v) => v.status !== 'breakdown' && v.status !== 'under_maintenance' && v.status !== 'inactive',
  )
  const activeInstructors = instructors.filter(
    (i) => i.status === 'active' && (i.activeLeaves || []).length === 0,
  )

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-navy-900 dark:text-white">Intelligent Disruption Management</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Automatic lesson reassignment for vehicle breakdowns &amp; instructor leave • No lesson credit deducted
        </p>
      </div>

      {error && <Alert type="error" message={error} />}

      <Card className="space-y-4">
        <h3 className="text-base font-semibold text-navy-900 dark:text-white">Trigger Disruption Reassignment</h3>
        <form onSubmit={runDisruption} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium">Disruption Type</label>
            <select
              value={disruptionType}
              onChange={(e) => {
                const t = e.target.value as 'vehicle_breakdown' | 'instructor_sick'
                setDisruptionType(t)
                setTargetId(
                  t === 'vehicle_breakdown'
                    ? (availableForBreakdown[0]?.id || '')
                    : (activeInstructors[0]?.id || ''),
                )
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
            >
              <option value="vehicle_breakdown">Vehicle Breakdown</option>
              <option value="instructor_sick">Instructor Sick Leave</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Target Resource</label>
            <select
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
            >
              {disruptionType === 'vehicle_breakdown'
                ? availableForBreakdown.map((v) => <option key={v.id} value={v.id}>{v.id} — {v.label}</option>)
                : activeInstructors.map((i) => <option key={i.id} value={i.id}>{i.id} — {i.name}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Reason</label>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
            />
          </div>
          <div className="flex items-end">
            <Button type="submit" variant="danger" className="w-full">
              <Zap className="h-4 w-4" />
              Reassign Affected Lessons
            </Button>
          </div>
        </form>

        {lastResult && (
          <Alert
            type={lastResult.idempotentReplay ? 'info' : 'success'}
            message={`${lastResult.idempotentReplay ? '[Idempotent Replay] ' : ''}Affected: ${lastResult.affectedCount} | Reassigned: ${lastResult.reassigned.length} | Needs Rebooking: ${lastResult.needsRebooking.length} | RTO Conflicts: ${lastResult.rtoConflicts.length} | Credits Deducted: None`}
          />
        )}
      </Card>

      <Card className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-navy-900 dark:text-white">Processed Disruption Events</h3>
          <Button variant="ghost" size="sm" onClick={load}><RefreshCw className="h-3.5 w-3.5" /></Button>
        </div>
        {events.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">No disruption events processed yet.</p>
        ) : (
          <div className="space-y-2.5">
            {events.map((ev) => (
              <div key={ev.eventId} className="rounded-lg border border-slate-200 p-3 dark:border-navy-700">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-500" />
                    <span className="font-mono text-xs font-semibold">{ev.eventId}</span>
                    <Badge variant="amber">{ev.disruptionType}</Badge>
                    <Badge variant="navy">{ev.targetId}</Badge>
                  </div>
                  <span className="text-xs text-slate-500">
                    Affected: {ev.affectedCount} • Reassigned: {ev.reassigned.length} • Queued: {ev.needsRebooking.length}
                  </span>
                </div>
                {ev.reason && <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{ev.reason}</p>}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
