import React, { useEffect, useState } from 'react'
import { CalendarOff, Car, CheckCircle2, Clock, Phone, Plus, UserCheck, UserPlus } from 'lucide-react'
import { apiRequest } from '../../../shared/api'
import { opsApi } from '../api'
import type { Instructor } from '../types'
import { useAuth } from '../../../shared/auth'
import { Alert, Badge, Button, Card, Spinner, formatPaise } from '../../../shared/ui'

export const InstructorsPage: React.FC = () => {
  const { user } = useAuth()
  const [instructors, setInstructors] = useState<Instructor[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [filterType, setFilterType] = useState('')
  const [filterGender, setFilterGender] = useState('')
  const [demoDate, setDemoDate] = useState('')
  const [leaveTarget, setLeaveTarget] = useState<Instructor | null>(null)
  const [leaveType, setLeaveType] = useState<'sick' | 'planned'>('sick')
  const [leaveReason, setLeaveReason] = useState('Called in sick')
  const [endingLeaveId, setEndingLeaveId] = useState<string | null>(null)
  const [shiftTarget, setShiftTarget] = useState<Instructor | null>(null)
  const [savingShifts, setSavingShifts] = useState(false)
  const [morningStart, setMorningStart] = useState('06:00')
  const [morningEnd, setMorningEnd] = useState('13:00')
  const [eveningStart, setEveningStart] = useState('13:00')
  const [eveningEnd, setEveningEnd] = useState('20:00')
  const [dayShifts, setDayShifts] = useState<Record<number, { morning: boolean; evening: boolean }>>({})

  const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat (Weekend)', 'Sun (Weekend)']

  const openShiftModal = (ins: Instructor) => {
    setShiftTarget(ins)
    const firstM = ins.shifts.find((s) => s.shiftType === 'morning')
    const firstE = ins.shifts.find((s) => s.shiftType === 'evening')
    setMorningStart(firstM?.startTime || '06:00')
    setMorningEnd(firstM?.endTime || '13:00')
    setEveningStart(firstE?.startTime || '13:00')
    setEveningEnd(firstE?.endTime || '20:00')
    const grid: Record<number, { morning: boolean; evening: boolean }> = {}
    for (let d = 0; d < 7; d++) {
      grid[d] = {
        morning: ins.shifts.some((s) => s.dayOfWeek === d && s.shiftType === 'morning' && s.isActive),
        evening: ins.shifts.some((s) => s.dayOfWeek === d && s.shiftType === 'evening' && s.isActive),
      }
    }
    setDayShifts(grid)
    setError(null)
    setNotice(null)
  }

  const submitShifts = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!shiftTarget) return
    const payload: { dayOfWeek: number; shiftType: 'morning' | 'evening'; startTime: string; endTime: string; isActive: boolean }[] = []
    for (let d = 0; d < 7; d++) {
      const ds = dayShifts[d] || { morning: false, evening: false }
      if (ds.morning) {
        payload.push({ dayOfWeek: d, shiftType: 'morning', startTime: morningStart, endTime: morningEnd, isActive: true })
      }
      if (ds.evening) {
        payload.push({ dayOfWeek: d, shiftType: 'evening', startTime: eveningStart, endTime: eveningEnd, isActive: true })
      }
    }
    setSavingShifts(true)
    setError(null)
    setNotice(null)
    try {
      await opsApi.updateShifts(shiftTarget.id, payload)
      setNotice(`Updated shifts for ${shiftTarget.name} (${shiftTarget.id}).`)
      setShiftTarget(null)
      await load()
    } catch (err: any) {
      setError(err.message || 'Failed to update shifts')
    } finally {
      setSavingShifts(false)
    }
  }
  const [accountTarget, setAccountTarget] = useState<Instructor | null>(null)
  const [accountEmail, setAccountEmail] = useState('')
  const [accountPassword, setAccountPassword] = useState('')
  const [creatingAccount, setCreatingAccount] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [addingInstructor, setAddingInstructor] = useState(false)
  const [addForm, setAddForm] = useState({
    name: '',
    phone: '',
    email: '',
    gender: 'male' as 'male' | 'female' | 'other',
    qualifications: 'LMV-TR',
    experienceYears: 2,
    hourlyRateRupees: 200,
    car: true,
    scooter: false,
    morning: true,
    evening: true,
    bio: '',
  })

  const submitAddInstructor = async (e: React.FormEvent) => {
    e.preventDefault()
    const vehicleTypes: ('car' | 'scooter')[] = []
    if (addForm.car) vehicleTypes.push('car')
    if (addForm.scooter) vehicleTypes.push('scooter')
    if (vehicleTypes.length === 0) {
      setError('Select at least one vehicle qualification (Car or Scooter).')
      return
    }
    const shifts: ('morning' | 'evening')[] = []
    if (addForm.morning) shifts.push('morning')
    if (addForm.evening) shifts.push('evening')
    if (shifts.length === 0) {
      setError('Select at least one shift (Morning or Evening).')
      return
    }
    setAddingInstructor(true)
    setError(null)
    setNotice(null)
    try {
      const created = await opsApi.createInstructor({
        name: addForm.name.trim(),
        phone: addForm.phone.trim(),
        email: addForm.email.trim() || null,
        gender: addForm.gender,
        qualifications: addForm.qualifications.trim() || 'LMV-TR',
        experienceYears: Number(addForm.experienceYears) || 0,
        vehicleTypes,
        hourlyRatePaise: Math.round((Number(addForm.hourlyRateRupees) || 0) * 100),
        bio: addForm.bio.trim() || null,
        shifts,
      })
      setNotice(`Added instructor ${created.name} (${created.id}).`)
      setAddOpen(false)
      setAddForm({
        name: '',
        phone: '',
        email: '',
        gender: 'male',
        qualifications: 'LMV-TR',
        experienceYears: 2,
        hourlyRateRupees: 200,
        car: true,
        scooter: false,
        morning: true,
        evening: true,
        bio: '',
      })
      await load()
    } catch (err: any) {
      setError(err.message || 'Failed to add instructor')
    } finally {
      setAddingInstructor(false)
    }
  }

  const openAccountModal = (ins: Instructor) => {
    setAccountTarget(ins)
    setAccountEmail(ins.email || `${ins.id.toLowerCase()}@firstgear.in`)
    setAccountPassword('')
  }

  const submitAccount = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!accountTarget) return
    setCreatingAccount(true)
    setError(null)
    setNotice(null)
    try {
      const res = await apiRequest<{ email: string }>(`/operations/instructors/${accountTarget.id}/account`, {
        method: 'POST',
        body: JSON.stringify({
          email: accountEmail.trim(),
          password: accountPassword,
          name: accountTarget.name,
          phone: accountTarget.phone,
        }),
      })
      setNotice(`Created instructor account for ${accountTarget.name} (${res.email}).`)
      setAccountTarget(null)
      setAccountPassword('')
    } catch (err: any) {
      setError(err.message || 'Failed to create instructor account')
    } finally {
      setCreatingAccount(false)
    }
  }

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      const [meta, list] = await Promise.all([
        opsApi.getMeta(),
        opsApi.listInstructors({
          vehicleType: filterType || undefined,
          gender: filterGender || undefined,
        }),
      ])
      setDemoDate(meta.demoDate)
      setInstructors(list)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [filterType, filterGender])

  const submitLeave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!leaveTarget || !demoDate) return
    setError(null)
    setNotice(null)
    try {
      const res = await opsApi.addLeave(leaveTarget.id, {
        leaveType,
        start: `${demoDate}T06:00:00+05:30`,
        end: `${demoDate}T20:00:00+05:30`,
        reason: leaveReason,
        autoReassign: true,
      })
      const reassigned = res.disruptionResult?.reassigned?.length || 0
      const queued = res.disruptionResult?.needsRebooking?.length || 0
      setNotice(`Recorded ${leaveType} leave for ${leaveTarget.name}. Reassigned: ${reassigned}, Queued: ${queued}.`)
      setLeaveTarget(null)
      await load()
    } catch (err: any) {
      setError(err.message)
    }
  }

  const handleEndLeave = async (ins: Instructor) => {
    const active = ins.activeLeaves[0]
    if (!active) return
    setEndingLeaveId(active.id)
    setError(null)
    setNotice(null)
    try {
      await opsApi.endLeave(ins.id, active.id)
      setNotice(`Ended leave for ${ins.name}. Status restored to Active.`)
      await load()
    } catch (err: any) {
      setError(err.message || 'Failed to end leave')
    } finally {
      setEndingLeaveId(null)
    }
  }

  const canManage = user?.role === 'admin' || user?.role === 'staff'

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-navy-900 dark:text-white">Instructors, Shifts &amp; Leave</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {instructors.length} trainer{instructors.length === 1 ? '' : 's'} • Morning (06:00–13:00) &amp; Evening (13:00–20:00) shifts
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-navy-700 dark:bg-navy-900"
          >
            <option value="">All Vehicle Types</option>
            <option value="car">Car Qualified</option>
            <option value="scooter">Scooter Qualified</option>
          </select>
          <select
            value={filterGender}
            onChange={(e) => setFilterGender(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-navy-700 dark:bg-navy-900"
          >
            <option value="">All Genders</option>
            <option value="female">Female Instructors</option>
            <option value="male">Male Instructors</option>
          </select>
          {canManage && (
            <Button onClick={() => setAddOpen(true)}>
              <Plus className="h-4 w-4" /> Add Instructor
            </Button>
          )}
        </div>
      </div>

      {error && <Alert type="error" message={error} />}
      {notice && <Alert type="success" message={notice} />}

      {loading ? (
        <Spinner label="Loading instructors..." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {instructors.map((ins) => {
            const onLeave = ins.activeLeaves.length > 0
            const hasMorning = ins.shifts.some((s) => s.shiftType === 'morning' && s.isActive)
            const hasEvening = ins.shifts.some((s) => s.shiftType === 'evening' && s.isActive)
            return (
              <Card key={ins.id} className="flex flex-col justify-between gap-3">
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-teal-700 dark:text-teal-300">{ins.id}</span>
                        <h3 className="font-semibold text-navy-900 dark:text-white">{ins.name}</h3>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {ins.qualifications} • {ins.experienceYears} yrs exp
                      </p>
                    </div>
                    <Badge variant={onLeave ? 'rose' : 'teal'}>
                      {onLeave ? 'On Leave' : 'Active'}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {ins.vehicleTypes.map((vt) => (
                      <Badge key={vt} variant="navy">
                        <Car className="mr-1 h-3 w-3" />
                        {vt}
                      </Badge>
                    ))}
                    <Badge variant="slate">{ins.gender}</Badge>
                    {hasMorning && <Badge variant="teal">Morning</Badge>}
                    {hasEvening && <Badge variant="amber">Evening</Badge>}
                    {ins.shifts.some((s) => (s.dayOfWeek === 5 || s.dayOfWeek === 6) && s.isActive) && (
                      <Badge variant="navy">Weekend</Badge>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2.5 text-center dark:bg-navy-800/70">
                    <div>
                      <div className="text-sm font-bold text-navy-900 dark:text-white">{ins.assignedLessons}</div>
                      <div className="text-[11px] text-slate-500">Assigned</div>
                    </div>
                    <div>
                      <div className="text-sm font-bold text-teal-700 dark:text-teal-300">{ins.completedLessons}</div>
                      <div className="text-[11px] text-slate-500">Completed</div>
                    </div>
                    <div>
                      <div className="text-sm font-bold text-navy-900 dark:text-white">{ins.teachingHours}h</div>
                      <div className="text-[11px] text-slate-500">Taught</div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                    <span className="flex items-center gap-1"><Phone className="h-3.5 w-3.5" /> {ins.phone}</span>
                    <span className="font-semibold text-navy-900 dark:text-teal-200">{formatPaise(ins.hourlyRatePaise)}/hr</span>
                  </div>

                  {onLeave && (
                    <div className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs text-rose-800 dark:border-rose-800/60 dark:bg-rose-900/20 dark:text-rose-200">
                      <CalendarOff className="mr-1 inline h-3.5 w-3.5" />
                      {ins.activeLeaves[0].leaveType.toUpperCase()}: {ins.activeLeaves[0].reason || 'Unavailable'}
                    </div>
                  )}
                </div>

                {canManage && (
                  <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-2.5 dark:border-navy-700">
                    {user?.role === 'admin' && (
                      <Button variant="secondary" size="sm" onClick={() => openShiftModal(ins)}>
                        <Clock className="h-3.5 w-3.5" />
                        Edit Shifts
                      </Button>
                    )}
                    <Button variant="secondary" size="sm" onClick={() => openAccountModal(ins)}>
                      <UserPlus className="h-3.5 w-3.5" />
                      Create Account
                    </Button>
                    {onLeave ? (
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={endingLeaveId === ins.activeLeaves[0].id}
                        onClick={() => handleEndLeave(ins)}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {endingLeaveId === ins.activeLeaves[0].id ? 'Ending...' : 'End Leave'}
                      </Button>
                    ) : (
                      <Button variant="secondary" size="sm" onClick={() => setLeaveTarget(ins)}>
                        <CalendarOff className="h-3.5 w-3.5" />
                        Mark Leave &amp; Auto-Reassign
                      </Button>
                    )}
                  </div>
                )}
              </Card>
            )
          })}
        </div>
      )}

      {leaveTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-md space-y-4">
            <h3 className="text-base font-bold text-navy-900 dark:text-white">
              Record Leave — {leaveTarget.name} ({leaveTarget.id})
            </h3>
            <form onSubmit={submitLeave} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium">Leave Type</label>
                <select
                  value={leaveType}
                  onChange={(e) => setLeaveType(e.target.value as 'sick' | 'planned')}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
                >
                  <option value="sick">Sick Leave (triggers auto-reassignment)</option>
                  <option value="planned">Planned Leave</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Reason</label>
                <input
                  value={leaveReason}
                  onChange={(e) => setLeaveReason(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
                />
              </div>
              <p className="text-xs text-slate-500">
                Applies to demo day <span className="font-mono">{demoDate}</span> (06:00–20:00). Affected lessons will be reassigned to qualified free instructors without deducting credits.
              </p>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" onClick={() => setLeaveTarget(null)}>Cancel</Button>
                <Button type="submit">Save Leave</Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {accountTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-md space-y-4">
            <h3 className="text-base font-bold text-navy-900 dark:text-white">
              Create Login Account — {accountTarget.name} ({accountTarget.id})
            </h3>
            <form onSubmit={submitAccount} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium">Login Email</label>
                <input
                  type="email"
                  required
                  value={accountEmail}
                  onChange={(e) => setAccountEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Temporary Password (min 6 chars)</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={accountPassword}
                  onChange={(e) => setAccountPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <Button type="button" variant="secondary" onClick={() => setAccountTarget(null)}>Cancel</Button>
                <Button type="submit" disabled={creatingAccount}>
                  {creatingAccount ? 'Creating...' : 'Create Account'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="max-h-[90vh] w-full max-w-lg overflow-y-auto space-y-4">
            <h3 className="text-base font-bold text-navy-900 dark:text-white">Add New Instructor</h3>
            <form onSubmit={submitAddInstructor} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium">Full Name *</label>
                  <input
                    required
                    value={addForm.name}
                    onChange={(e) => setAddForm({ ...addForm, name: e.target.value })}
                    placeholder="e.g. Vikram Kulkarni"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Mobile Number *</label>
                  <input
                    required
                    value={addForm.phone}
                    onChange={(e) => setAddForm({ ...addForm, phone: e.target.value })}
                    placeholder="e.g. 9810000111"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium">Email (optional)</label>
                  <input
                    type="email"
                    value={addForm.email}
                    onChange={(e) => setAddForm({ ...addForm, email: e.target.value })}
                    placeholder="e.g. vikram@firstgear.in"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Gender</label>
                  <select
                    value={addForm.gender}
                    onChange={(e) => setAddForm({ ...addForm, gender: e.target.value as 'male' | 'female' | 'other' })}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
                  >
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                    <option value="other">Other</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Qualifications</label>
                <input
                  value={addForm.qualifications}
                  onChange={(e) => setAddForm({ ...addForm, qualifications: e.target.value })}
                  placeholder="e.g. LMV-TR, Defensive Driving"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium">Experience (Years)</label>
                  <input
                    type="number"
                    min={0}
                    value={addForm.experienceYears}
                    onChange={(e) => setAddForm({ ...addForm, experienceYears: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Hourly Rate (₹/hr)</label>
                  <input
                    type="number"
                    min={0}
                    value={addForm.hourlyRateRupees}
                    onChange={(e) => setAddForm({ ...addForm, hourlyRateRupees: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium">Vehicle Types</label>
                  <div className="flex gap-4 pt-1 text-xs">
                    <label className="inline-flex items-center gap-1.5">
                      <input type="checkbox" checked={addForm.car} onChange={(e) => setAddForm({ ...addForm, car: e.target.checked })} />
                      Car
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input type="checkbox" checked={addForm.scooter} onChange={(e) => setAddForm({ ...addForm, scooter: e.target.checked })} />
                      Scooter
                    </label>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Shifts</label>
                  <div className="flex gap-4 pt-1 text-xs">
                    <label className="inline-flex items-center gap-1.5">
                      <input type="checkbox" checked={addForm.morning} onChange={(e) => setAddForm({ ...addForm, morning: e.target.checked })} />
                      Morning
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input type="checkbox" checked={addForm.evening} onChange={(e) => setAddForm({ ...addForm, evening: e.target.checked })} />
                      Evening
                    </label>
                  </div>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Bio / Notes (optional)</label>
                <textarea
                  rows={2}
                  value={addForm.bio}
                  onChange={(e) => setAddForm({ ...addForm, bio: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <Button type="button" variant="secondary" onClick={() => setAddOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={addingInstructor}>
                  {addingInstructor ? 'Adding...' : 'Add Instructor'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {shiftTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="max-h-[90vh] w-full max-w-xl overflow-y-auto space-y-4">
            <h3 className="text-base font-bold text-navy-900 dark:text-white">
              Manage Shifts &amp; Weekend — {shiftTarget.name} ({shiftTarget.id})
            </h3>
            <form onSubmit={submitShifts} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-slate-200 p-3 dark:border-navy-700 space-y-2">
                  <p className="text-xs font-semibold text-teal-700 dark:text-teal-300">Morning Shift Hours</p>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="time"
                      value={morningStart}
                      onChange={(e) => setMorningStart(e.target.value)}
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-navy-700 dark:bg-navy-800"
                    />
                    <input
                      type="time"
                      value={morningEnd}
                      onChange={(e) => setMorningEnd(e.target.value)}
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-navy-700 dark:bg-navy-800"
                    />
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 p-3 dark:border-navy-700 space-y-2">
                  <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">Evening Shift Hours</p>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="time"
                      value={eveningStart}
                      onChange={(e) => setEveningStart(e.target.value)}
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-navy-700 dark:bg-navy-800"
                    />
                    <input
                      type="time"
                      value={eveningEnd}
                      onChange={(e) => setEveningEnd(e.target.value)}
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-navy-700 dark:bg-navy-800"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    const next: Record<number, { morning: boolean; evening: boolean }> = {}
                    for (let d = 0; d < 7; d++) next[d] = { morning: d < 5, evening: d < 5 }
                    setDayShifts(next)
                  }}
                >
                  Weekdays Only (Mon–Fri)
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setDayShifts((prev) => ({
                      ...prev,
                      5: { morning: true, evening: true },
                      6: { morning: true, evening: true },
                    }))
                  }}
                >
                  Enable Weekend (Sat–Sun)
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setDayShifts((prev) => ({
                      ...prev,
                      5: { morning: false, evening: false },
                      6: { morning: false, evening: false },
                    }))
                  }}
                >
                  Disable Weekend (Sat–Sun)
                </Button>
              </div>

              <div className="overflow-hidden rounded-lg border border-slate-200 dark:border-navy-700">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-navy-800/60 text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="px-3 py-2 text-left">Day</th>
                      <th className="px-3 py-2 text-center">Morning ({morningStart}–{morningEnd})</th>
                      <th className="px-3 py-2 text-center">Evening ({eveningStart}–{eveningEnd})</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-navy-700">
                    {DAY_NAMES.map((dayLabel, d) => {
                      const ds = dayShifts[d] || { morning: false, evening: false }
                      const isWeekend = d >= 5
                      return (
                        <tr key={dayLabel} className={isWeekend ? 'bg-amber-50/40 dark:bg-amber-950/10' : ''}>
                          <td className="px-3 py-2 font-medium text-navy-900 dark:text-white">{dayLabel}</td>
                          <td className="px-3 py-2 text-center">
                            <input
                              type="checkbox"
                              checked={ds.morning}
                              onChange={(e) =>
                                setDayShifts((prev) => ({
                                  ...prev,
                                  [d]: { ...(prev[d] || { morning: false, evening: false }), morning: e.target.checked },
                                }))
                              }
                            />
                          </td>
                          <td className="px-3 py-2 text-center">
                            <input
                              type="checkbox"
                              checked={ds.evening}
                              onChange={(e) =>
                                setDayShifts((prev) => ({
                                  ...prev,
                                  [d]: { ...(prev[d] || { morning: false, evening: false }), evening: e.target.checked },
                                }))
                              }
                            />
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <Button type="button" variant="secondary" onClick={() => setShiftTarget(null)}>Cancel</Button>
                <Button type="submit" disabled={savingShifts}>
                  {savingShifts ? 'Saving...' : 'Save Shifts'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  )
}
