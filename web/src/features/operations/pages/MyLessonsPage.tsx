import React, { useEffect, useState } from 'react'
import { Calendar, Clock, XCircle } from 'lucide-react'
import { opsApi } from '../api'
import type { Lesson, SlotItem, UsageSummary } from '../types'
import { useAuth } from '../../../shared/auth'
import { Alert, Badge, Button, Card, Spinner, formatDateIST, formatPaise, formatTimeIST } from '../../../shared/ui'

export const MyLessonsPage: React.FC = () => {
  const { user } = useAuth()
  const learnerId = user?.role === 'learner' && user.learnerId ? user.learnerId : 'L01'

  const [usage, setUsage] = useState<UsageSummary | null>(null)
  const [lessons, setLessons] = useState<Lesson[]>([])
  const [slots, setSlots] = useState<SlotItem[]>([])
  const [date, setDate] = useState('')
  const [kind, setKind] = useState<'road' | 'extra' | 'simulator' | 'theory' | 'refresher'>('road')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const load = async (targetDate?: string) => {
    setLoading(true)
    setError(null)
    try {
      const meta = await opsApi.getMeta()
      const d = targetDate || date || meta.demoDate
      if (!date) setDate(d)
      const [u, ls] = await Promise.all([
        opsApi.getUsage(learnerId),
        opsApi.listLessons({ learnerId }),
      ])
      setUsage(u)
      setLessons(ls)
      const sl = await opsApi.getSlots({
        date: d,
        vehicleType: u.vehicleType || 'car',
        kind,
        learnerId,
      })
      setSlots(sl)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [learnerId, date, kind])

  const handleBook = async (slot: SlotItem) => {
    setError(null)
    setNotice(null)
    try {
      const res = await opsApi.createBooking({
        learnerId,
        enrollmentId: usage?.enrollmentId || null,
        kind,
        vehicleType: usage?.vehicleType || 'car',
        start: slot.start,
        end: slot.end,
        vehicleId: slot.vehicleId,
        instructorId: slot.instructorId,
        confirmExtraCharge: kind === 'extra',
      })
      setNotice(`Confirmed lesson ${res.id} on ${formatDateIST(res.start)} at ${formatTimeIST(res.start)}.`)
      await load(date)
    } catch (err: any) {
      setError(`${err.code}: ${err.message}`)
    }
  }

  const handleCancel = async (lesson: Lesson) => {
    setError(null)
    setNotice(null)
    try {
      const res = await opsApi.cancelLesson(lesson.id, { source: 'learner', reason: 'Learner cancelled via portal' })
      setNotice(
        res.consumed
          ? `Lesson ${res.id} late-cancelled (< 3 hours before start). 1 course credit was consumed.`
          : `Lesson ${res.id} cancelled (≥ 3 hours before start). Course credit was preserved.`,
      )
      await load(date)
    } catch (err: any) {
      setError(err.message)
    }
  }

  if (loading && !usage) return <Spinner label="Loading your course & lessons..." />

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-navy-900 dark:text-white">My Lessons &amp; Self-Booking</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Learner <span className="font-mono">{learnerId}</span> • Cancel ≥ 3 hours before start to keep your credit
        </p>
      </div>

      {error && <Alert type="error" message={error} />}
      {notice && <Alert type="success" message={notice} />}

      {usage && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Card className="p-4">
            <div className="text-xs text-slate-500">Included Road Lessons</div>
            <div className="mt-1 text-2xl font-bold text-navy-900 dark:text-white">{usage.totalIncluded}</div>
            <div className="text-[11px] text-slate-500">Course: {usage.courseCode || 'Trial'}</div>
          </Card>
          <Card className="p-4">
            <div className="text-xs text-slate-500">Consumed</div>
            <div className="mt-1 text-2xl font-bold text-navy-900 dark:text-white">{usage.consumed}</div>
            <div className="text-[11px] text-slate-500">{usage.completedIncluded} done, {usage.lateCancelledIncluded} late-cancel</div>
          </Card>
          <Card className="p-4">
            <div className="text-xs text-slate-500">Reserved Future</div>
            <div className="mt-1 text-2xl font-bold text-amber-600">{usage.reservedFuture}</div>
          </Card>
          <Card className="p-4">
            <div className="text-xs text-slate-500">Remaining Credits</div>
            <div className="mt-1 text-2xl font-bold text-teal-600">{usage.remaining}</div>
          </Card>
          <Card className="p-4">
            <div className="text-xs text-slate-500">Simulator / Theory</div>
            <div className="mt-1 text-2xl font-bold text-navy-900 dark:text-white">{usage.simulatorCount} / {usage.theoryCount}</div>
            <div className="text-[11px] text-slate-500">Extra rate: {formatPaise(usage.extraPricePaise)}</div>
          </Card>
        </div>
      )}

      {/* Self-booking panel */}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-semibold text-navy-900 dark:text-white">Book a New Slot</h3>
          <div className="flex flex-wrap gap-2">
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-navy-700 dark:bg-navy-800"
            />
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as any)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-navy-700 dark:bg-navy-800"
            >
              <option value="road">Road Lesson (Included)</option>
              <option value="extra">Extra Lesson (₹450)</option>
              <option value="simulator">Simulator Session</option>
              <option value="theory">Theory Session</option>
              <option value="refresher">Refresher (60 min)</option>
            </select>
          </div>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {slots.slice(0, 8).map((s, idx) => (
            <div key={`${s.start}-${idx}`} className="flex items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-navy-700">
              <div>
                <div className="text-sm font-semibold">{formatTimeIST(s.start)}–{formatTimeIST(s.end)}</div>
                <div className="text-xs text-slate-500">{s.instructorName}</div>
                <div className="text-[11px] text-slate-400">{s.vehicleId || 'No vehicle'}</div>
              </div>
              <Button size="sm" onClick={() => handleBook(s)}>Book</Button>
            </div>
          ))}
          {slots.length === 0 && (
            <div className="col-span-full py-4 text-center text-sm text-slate-500">
              No free slots on {date}. Try another date.
            </div>
          )}
        </div>
      </Card>

      {/* Upcoming & previous lessons */}
      <Card className="space-y-3">
        <h3 className="text-base font-semibold text-navy-900 dark:text-white">Lesson History &amp; Upcoming</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-navy-700">
              <tr>
                <th className="py-2 pr-3">ID</th>
                <th className="py-2 pr-3">Date / Time</th>
                <th className="py-2 pr-3">Kind</th>
                <th className="py-2 pr-3">Instructor</th>
                <th className="py-2 pr-3">Vehicle</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
              {lessons.map((l) => (
                <tr key={l.id}>
                  <td className="py-2.5 pr-3 font-mono text-xs">{l.id}</td>
                  <td className="py-2.5 pr-3 whitespace-nowrap">
                    {formatDateIST(l.start)} • {formatTimeIST(l.start)}–{formatTimeIST(l.end)}
                  </td>
                  <td className="py-2.5 pr-3"><Badge variant="navy">{l.kind}</Badge></td>
                  <td className="py-2.5 pr-3">{l.instructorName || l.instructorId}</td>
                  <td className="py-2.5 pr-3 font-mono text-xs">{l.vehicleId || '—'}</td>
                  <td className="py-2.5 pr-3">
                    <Badge variant={l.status === 'booked' ? 'teal' : l.status === 'completed' ? 'navy' : l.status === 'late_cancelled' ? 'rose' : 'amber'}>
                      {l.status.replace('_', ' ')}
                    </Badge>
                  </td>
                  <td className="py-2.5">
                    {l.status === 'booked' && (
                      <Button variant="ghost" size="sm" onClick={() => handleCancel(l)}>
                        <XCircle className="h-3.5 w-3.5 text-rose-500" />
                        Cancel
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
