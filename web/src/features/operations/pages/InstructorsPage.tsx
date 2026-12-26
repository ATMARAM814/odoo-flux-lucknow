import React, { useEffect, useState } from 'react'
import { CalendarOff, Car, Clock, Phone, UserCheck, UserPlus } from 'lucide-react'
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
  const [accountTarget, setAccountTarget] = useState<Instructor | null>(null)
  const [accountEmail, setAccountEmail] = useState('')
  const [accountPassword, setAccountPassword] = useState('')
  const [creatingAccount, setCreatingAccount] = useState(false)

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

  const canManage = user?.role === 'admin' || user?.role === 'staff'

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-navy-900 dark:text-white">Instructors, Shifts &amp; Leave</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            10 seeded trainers • Morning (06:00–13:00) &amp; Evening (13:00–20:00) shifts
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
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
                    <Button variant="secondary" size="sm" onClick={() => openAccountModal(ins)}>
                      <UserPlus className="h-3.5 w-3.5" />
                      Create Account
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => setLeaveTarget(ins)}>
                      <CalendarOff className="h-3.5 w-3.5" />
                      Mark Leave &amp; Auto-Reassign
                    </Button>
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
    </div>
  )
}
