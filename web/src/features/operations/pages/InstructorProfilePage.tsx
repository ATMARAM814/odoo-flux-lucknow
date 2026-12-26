import React, { useEffect, useState } from 'react'
import { CalendarOff, Car, Clock, Edit3, Mail, Phone, Save, User, X } from 'lucide-react'
import { opsApi } from '../api'
import type { Instructor } from '../types'
import { useAuth } from '../../../shared/auth'
import { Alert, Badge, Button, Card, Spinner, formatDateIST, formatPaise } from '../../../shared/ui'

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export const InstructorProfilePage: React.FC = () => {
  const { user } = useAuth()
  const [profile, setProfile] = useState<Instructor | null>(null)
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [form, setForm] = useState({
    name: '',
    phone: '',
    email: '',
    gender: 'male' as 'male' | 'female' | 'other',
    qualifications: '',
    experienceYears: 1,
    vehicleTypes: ['car'] as ('car' | 'scooter')[],
    bio: '',
  })

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      const list = await opsApi.listInstructors()
      const mine =
        user?.instructorId
          ? list.find((i) => i.id === user.instructorId) || list[0]
          : list[0]
      if (mine) {
        setProfile(mine)
        setForm({
          name: mine.name,
          phone: mine.phone,
          email: mine.email || '',
          gender: mine.gender,
          qualifications: mine.qualifications,
          experienceYears: mine.experienceYears,
          vehicleTypes: mine.vehicleTypes,
          bio: mine.bio || '',
        })
      }
    } catch (err: any) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [user?.userId])

  const toggleVehicleType = (vt: 'car' | 'scooter') => {
    setForm((prev) => {
      const has = prev.vehicleTypes.includes(vt)
      const next = has ? prev.vehicleTypes.filter((x) => x !== vt) : [...prev.vehicleTypes, vt]
      return { ...prev, vehicleTypes: next.length > 0 ? next : [vt] }
    })
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!profile) return
    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      const updated = await opsApi.updateInstructor(profile.id, {
        name: form.name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim() || null,
        gender: form.gender,
        qualifications: form.qualifications.trim(),
        experienceYears: Number(form.experienceYears) || 0,
        vehicleTypes: form.vehicleTypes,
        bio: form.bio.trim() || null,
      })
      setProfile(updated)
      setEditing(false)
      setNotice('Profile updated successfully.')
    } catch (err: any) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <Spinner label="Loading your profile..." />
  if (!profile) return <Alert type="info" message="No instructor profile is linked to this account." />

  const onLeave = profile.activeLeaves.length > 0

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-navy-900 dark:text-white">My Instructor Profile</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            View and update your personal details, qualifications, shifts &amp; workload
          </p>
        </div>
        {!editing && (
          <Button onClick={() => setEditing(true)}>
            <Edit3 className="h-4 w-4" />
            Edit Profile
          </Button>
        )}
      </div>

      {error && <Alert type="error" message={error} />}
      {notice && <Alert type="success" message={notice} />}

      {editing ? (
        <Card>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-navy-900 dark:text-white">
                Edit Profile ({profile.id})
              </h3>
              <button type="button" onClick={() => setEditing(false)} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium">Full Name</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Phone Number</label>
                <input
                  required
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Email</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Gender</label>
                <select
                  value={form.gender}
                  onChange={(e) => setForm({ ...form, gender: e.target.value as any })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
                >
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Qualifications</label>
                <input
                  value={form.qualifications}
                  onChange={(e) => setForm({ ...form, qualifications: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Experience (Years)</label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={form.experienceYears}
                  onChange={(e) => setForm({ ...form, experienceYears: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium">Vehicle Types Qualified to Teach</label>
              <div className="flex gap-2">
                {(['car', 'scooter'] as const).map((vt) => (
                  <button
                    key={vt}
                    type="button"
                    onClick={() => toggleVehicleType(vt)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                      form.vehicleTypes.includes(vt)
                        ? 'border-teal-600 bg-teal-50 text-teal-700 dark:bg-teal-700/20 dark:text-teal-200'
                        : 'border-slate-300 text-slate-600 dark:border-navy-700 dark:text-slate-300'
                    }`}
                  >
                    <Car className="h-3.5 w-3.5" />
                    {vt === 'car' ? 'Dual-Control Car' : 'Scooter'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium">Bio / Speciality</label>
              <textarea
                rows={3}
                value={form.bio}
                onChange={(e) => setForm({ ...form, bio: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-navy-700">
              <Button type="button" variant="secondary" onClick={() => setEditing(false)}>Cancel</Button>
              <Button type="submit" disabled={saving}>
                <Save className="h-4 w-4" />
                {saving ? 'Saving...' : 'Save Changes'}
              </Button>
            </div>
          </form>
        </Card>
      ) : (
        <div className="grid gap-5 lg:grid-cols-3">
          <Card className="space-y-4 lg:col-span-2">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-navy-900 text-lg font-bold text-teal-300">
                  {profile.name.split(' ').map((n) => n[0]).join('').slice(0, 2)}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-bold text-navy-900 dark:text-white">{profile.name}</h3>
                    <span className="font-mono text-xs font-semibold text-teal-700 dark:text-teal-300">
                      {profile.id}
                    </span>
                  </div>
                  <p className="text-sm text-slate-500">{profile.qualifications}</p>
                </div>
              </div>
              <Badge variant={onLeave ? 'rose' : 'teal'}>
                {onLeave ? 'On Leave' : profile.status.toUpperCase()}
              </Badge>
            </div>

            {profile.bio && (
              <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700 dark:bg-navy-800/70 dark:text-slate-300">
                {profile.bio}
              </p>
            )}

            <div className="grid gap-3 text-sm sm:grid-cols-2">
              <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                <Phone className="h-4 w-4 text-teal-600" />
                <span>{profile.phone}</span>
              </div>
              <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                <Mail className="h-4 w-4 text-teal-600" />
                <span>{profile.email || 'Not set'}</span>
              </div>
              <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                <User className="h-4 w-4 text-teal-600" />
                <span className="capitalize">Gender: {profile.gender}</span>
              </div>
              <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                <Clock className="h-4 w-4 text-teal-600" />
                <span>{profile.experienceYears} years experience</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {profile.vehicleTypes.map((vt) => (
                <Badge key={vt} variant="navy">
                  <Car className="mr-1 h-3 w-3" />
                  {vt}
                </Badge>
              ))}
              <Badge variant="teal">Rate: {formatPaise(profile.hourlyRatePaise)} / hr (managed by Admin)</Badge>
            </div>
          </Card>

          <Card className="space-y-4">
            <h3 className="text-sm font-bold uppercase tracking-wide text-slate-500">Workload Summary</h3>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-navy-800">
                <div className="text-xl font-bold text-navy-900 dark:text-white">{profile.assignedLessons}</div>
                <div className="text-[11px] text-slate-500">Upcoming</div>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-navy-800">
                <div className="text-xl font-bold text-teal-600">{profile.completedLessons}</div>
                <div className="text-[11px] text-slate-500">Completed</div>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-navy-800">
                <div className="text-xl font-bold text-navy-900 dark:text-white">{profile.teachingHours}h</div>
                <div className="text-[11px] text-slate-500">Taught</div>
              </div>
            </div>

            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase text-slate-500">Weekly Shifts</h4>
              <div className="space-y-1.5 text-xs">
                {DAYS.map((day, idx) => {
                  const dayShifts = profile.shifts.filter((s) => s.dayOfWeek === idx && s.isActive)
                  return (
                    <div key={day} className="flex items-center justify-between border-b border-slate-100 pb-1 dark:border-navy-800">
                      <span className="font-medium text-slate-600 dark:text-slate-300">{day}</span>
                      <span className="text-slate-500">
                        {dayShifts.length > 0
                          ? dayShifts.map((s) => `${s.startTime}–${s.endTime}`).join(', ')
                          : 'Off'}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>

            {onLeave && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800 dark:border-rose-800/60 dark:bg-rose-900/20 dark:text-rose-200">
                <CalendarOff className="mr-1 inline h-3.5 w-3.5" />
                Active {profile.activeLeaves[0].leaveType} leave ({formatDateIST(profile.activeLeaves[0].start)}):{' '}
                {profile.activeLeaves[0].reason || 'Unavailable'}
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  )
}
