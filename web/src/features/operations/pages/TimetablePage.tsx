import React, { useEffect, useState } from 'react'
import { Calendar, Plus, RefreshCw } from 'lucide-react'
import { opsApi } from '../api'
import type { Instructor, Learner, Lesson, SlotItem, Vehicle } from '../types'
import { useAuth } from '../../../shared/auth'
import { Alert, Badge, Button, Card, Spinner, formatDateIST, formatPaise, formatTimeIST } from '../../../shared/ui'

export const TimetablePage: React.FC = () => {
  const { user } = useAuth()
  const [date, setDate] = useState('')
  const [viewMode, setViewMode] = useState<'daily' | 'slots'>('daily')
  const [lessons, setLessons] = useState<Lesson[]>([])
  const [slots, setSlots] = useState<SlotItem[]>([])
  const [learners, setLearners] = useState<Learner[]>([])
  const [instructors, setInstructors] = useState<Instructor[]>([])
  const [vehicles, setVehicles] = useState<Vehicle[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [filterInstructor, setFilterInstructor] = useState('')
  const [filterVehicle, setFilterVehicle] = useState('')
  const [filterKind, setFilterKind] = useState('')

  // Quick booking modal state
  const isLearner = user?.role === 'learner'
  const isInstructor = user?.role === 'instructor'
  const [selectedLearner, setSelectedLearner] = useState(
    user?.role === 'learner' && user.learnerId ? user.learnerId : 'L01',
  )
  const [bookingKind, setBookingKind] = useState<'road' | 'extra' | 'trial' | 'refresher' | 'simulator' | 'theory' | 'rto'>('road')
  const [vehicleType, setVehicleType] = useState<'car' | 'scooter'>('car')

  const loadAll = async (targetDate?: string) => {
    setLoading(true)
    setError(null)
    try {
      const meta = await opsApi.getMeta()
      const activeDate = targetDate || date || meta.demoDate
      if (!date) setDate(activeDate)
      const [ls, ins, veh, lrn, sl] = await Promise.all([
        opsApi.listLessons({
          from: activeDate,
          to: activeDate,
          instructorId: isInstructor ? user?.instructorId || undefined : filterInstructor || undefined,
          vehicleId: filterVehicle || undefined,
          kind: filterKind || undefined,
        }),
        opsApi.listInstructors(),
        opsApi.listVehicles(),
        opsApi.listLearners(),
        opsApi.getSlots({
          date: activeDate,
          vehicleType,
          kind: bookingKind,
          durationMin: bookingKind === 'refresher' ? 60 : vehicleType === 'scooter' ? 30 : 45,
          learnerId: isLearner ? user?.learnerId || undefined : undefined,
        }),
      ])
      setLessons(ls)
      setInstructors(ins)
      setVehicles(veh)
      setLearners(lrn)
      setSlots(sl)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [date, filterInstructor, filterVehicle, filterKind, vehicleType, bookingKind])

  const bookSlot = async (slot: SlotItem) => {
    setError(null)
    setNotice(null)
    try {
      const enrollmentMap: Record<string, string | null> = {
        L01: 'E01',
        L02: 'E02',
        L03: null,
        L04: 'E04',
        L05: 'E05',
      }
      const res = await opsApi.createBooking({
        learnerId: selectedLearner,
        enrollmentId: bookingKind === 'trial' ? null : enrollmentMap[selectedLearner] ?? null,
        kind: bookingKind,
        vehicleType,
        start: slot.start,
        end: slot.end,
        vehicleId: slot.vehicleId,
        instructorId: slot.instructorId,
        confirmExtraCharge: bookingKind === 'extra',
      })
      setNotice(`Booked ${res.id} for ${selectedLearner} at ${formatTimeIST(res.start)}–${formatTimeIST(res.end)} (${res.instructorId} / ${res.vehicleId || 'No vehicle'}).`)
      await loadAll(date)
    } catch (err: any) {
      setError(`${err.code || 'ERROR'}: ${err.message}`)
    }
  }

  const statusBadge = (st: Lesson['status']) => {
    const map: Record<string, 'teal' | 'navy' | 'amber' | 'rose' | 'slate'> = {
      booked: 'teal',
      completed: 'navy',
      cancelled: 'slate',
      late_cancelled: 'rose',
      needs_rebooking: 'amber',
    }
    return <Badge variant={map[st] || 'slate'}>{st.replace('_', ' ')}</Badge>
  }

  const unavailableVehicles = vehicles.filter((v) => v.status !== 'available')
  const leaveInstructors = instructors.filter((i) => i.activeLeaves.length > 0)

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-navy-900 dark:text-white">Interactive Timetable &amp; Smart Scheduler</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Manage daily lesson schedules and prevent double bookings · 6:00 AM – 8:00 PM IST
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-navy-700 dark:bg-navy-900"
          />
          <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 dark:border-navy-700 dark:bg-navy-900">
            <button
              onClick={() => setViewMode('daily')}
              className={`rounded-md px-3 py-1 text-xs font-medium ${viewMode === 'daily' ? 'bg-teal-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}
            >
              Scheduled Lessons
            </button>
            <button
              onClick={() => setViewMode('slots')}
              className={`rounded-md px-3 py-1 text-xs font-medium ${viewMode === 'slots' ? 'bg-teal-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}
            >
              Find &amp; Book Slot
            </button>
          </div>
          <Button variant="secondary" size="sm" onClick={() => loadAll(date)}>
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Resource alert strip */}
      <div className="flex flex-wrap gap-2">
        {leaveInstructors.map((i) => (
          <Badge key={i.id} variant="rose">
            Leave: {i.id} ({i.name})
          </Badge>
        ))}
        {unavailableVehicles.map((v) => (
          <Badge key={v.id} variant="amber">
            Unavailable: {v.id} ({v.status})
          </Badge>
        ))}
      </div>

      {error && <Alert type="error" message={error} />}
      {notice && <Alert type="success" message={notice} />}

      {viewMode === 'daily' ? (
        <Card className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <select
              value={filterInstructor}
              onChange={(e) => setFilterInstructor(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-navy-700 dark:bg-navy-800"
            >
              <option value="">All Instructors</option>
              {instructors.map((i) => (
                <option key={i.id} value={i.id}>{i.id} — {i.name}</option>
              ))}
            </select>
            <select
              value={filterVehicle}
              onChange={(e) => setFilterVehicle(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-navy-700 dark:bg-navy-800"
            >
              <option value="">All Vehicles</option>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>{v.id} — {v.label}</option>
              ))}
            </select>
            <select
              value={filterKind}
              onChange={(e) => setFilterKind(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-navy-700 dark:bg-navy-800"
            >
              <option value="">All Kinds</option>
              {['road', 'trial', 'extra', 'refresher', 'theory', 'simulator', 'rto'].map((k) => (
                <option key={k} value={k}>{k}</option>
              ))}
            </select>
          </div>

          {loading ? (
            <Spinner />
          ) : lessons.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              No lessons scheduled for {date} with the current filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-navy-700">
                  <tr>
                    <th className="py-2 pr-3">ID</th>
                    <th className="py-2 pr-3">Time</th>
                    <th className="py-2 pr-3">Learner</th>
                    <th className="py-2 pr-3">Kind</th>
                    <th className="py-2 pr-3">Instructor</th>
                    <th className="py-2 pr-3">Vehicle</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2">Notes / Pickup</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
                  {lessons.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50 dark:hover:bg-navy-800/50">
                      <td className="py-2.5 pr-3 font-mono text-xs font-semibold text-teal-700 dark:text-teal-300">{l.id}</td>
                      <td className="py-2.5 pr-3 whitespace-nowrap font-medium">
                        {formatTimeIST(l.start)}–{formatTimeIST(l.end)}
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="font-medium">{l.learnerName || l.learnerId}</div>
                        <div className="text-xs text-slate-500">{l.learnerId}</div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <Badge variant="navy">{l.kind}</Badge>
                        {l.chargePaise > 0 && <div className="mt-0.5 text-[11px] text-slate-500">{formatPaise(l.chargePaise)}</div>}
                      </td>
                      <td className="py-2.5 pr-3">{l.instructorName || l.instructorId}</td>
                      <td className="py-2.5 pr-3 font-mono text-xs">{l.vehicleId || '—'}</td>
                      <td className="py-2.5 pr-3">{statusBadge(l.status)}</td>
                      <td className="py-2.5 text-xs text-slate-500">
                        {l.pickup ? `Pickup: ${l.pickup}` : l.notes || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : (
        <Card className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Learner</label>
              <select
                value={selectedLearner}
                onChange={(e) => setSelectedLearner(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
              >
                {learners.map((l) => (
                  <option key={l.id} value={l.id}>{l.id} — {l.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Booking Kind</label>
              <select
                value={bookingKind}
                onChange={(e) => setBookingKind(e.target.value as any)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
              >
                <option value="road">Included Road Lesson</option>
                <option value="extra">Extra Paid Lesson (₹450)</option>
                <option value="trial">Trial Lesson</option>
                <option value="refresher">Refresher (60 min, ₹700)</option>
                <option value="simulator">Simulator Session</option>
                <option value="theory">Theory Session</option>
                <option value="rto">RTO Test Car Reservation</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Vehicle Type</label>
              <select
                value={vehicleType}
                onChange={(e) => setVehicleType(e.target.value as 'car' | 'scooter')}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
              >
                <option value="car">Car (Dual-Control, 45 min)</option>
                <option value="scooter">Scooter (30 min)</option>
              </select>
            </div>
          </div>

          {loading ? (
            <Spinner label="Computing conflict-free slots..." />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {slots.slice(0, 24).map((slot, idx) => (
                <div
                  key={`${slot.start}-${slot.instructorId}-${idx}`}
                  className="flex items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-navy-700"
                >
                  <div>
                    <div className="text-sm font-bold text-navy-900 dark:text-white">
                      {formatTimeIST(slot.start)}–{formatTimeIST(slot.end)}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      {slot.instructorName} ({slot.instructorId})
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {slot.vehicleId ? `${slot.vehicleId} • ${slot.vehicleRegNo}` : 'No vehicle required'} • {slot.shiftType}
                    </div>
                  </div>
                  {(user?.role === 'admin' || user?.role === 'staff' || user?.role === 'learner') && (
                    <Button size="sm" onClick={() => bookSlot(slot)}>
                      <Plus className="h-3.5 w-3.5" />
                      Book
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  )
}
