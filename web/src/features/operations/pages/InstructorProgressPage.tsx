import React, { useEffect, useState } from 'react'
import { CheckCircle2, ClipboardCheck } from 'lucide-react'
import { opsApi } from '../api'
import type { Lesson } from '../types'
import { useAuth } from '../../../shared/auth'
import { Alert, Badge, Button, Card, Spinner, formatDateIST, formatTimeIST } from '../../../shared/ui'

export const InstructorProgressPage: React.FC = () => {
  const { user } = useAuth()
  const [lessons, setLessons] = useState<Lesson[]>([])
  const [selected, setSelected] = useState<Lesson | null>(null)
  const [skillsCatalog, setSkillsCatalog] = useState<{ car: { code: string; label: string }[]; scooter: { code: string; label: string }[] }>({ car: [], scooter: [] })
  const [ratings, setRatings] = useState<Record<string, number>>({})
  const [actualMinutes, setActualMinutes] = useState(45)
  const [driverId, setDriverId] = useState('')
  const [feedbackText, setFeedbackText] = useState('')
  const [weaknesses, setWeaknesses] = useState('')
  const [nextPractice, setNextPractice] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      const [meta, ls] = await Promise.all([
        opsApi.getMeta(),
        opsApi.listLessons(user?.role === 'instructor' && user.instructorId ? { instructorId: user.instructorId } : {}),
      ])
      setSkillsCatalog(meta.skills)
      setLessons(ls.filter((l) => l.status === 'booked' || l.status === 'completed').slice(-12).reverse())
    } catch (err: any) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [user?.userId])

  const openLesson = (l: Lesson) => {
    setSelected(l)
    setActualMinutes(l.vehicleType === 'scooter' ? 30 : 45)
    setDriverId(l.learnerId)
    const list = l.vehicleType === 'scooter' ? skillsCatalog.scooter : skillsCatalog.car
    const init: Record<string, number> = {}
    list.forEach((s) => { init[s.code] = 3 })
    setRatings(init)
    setNotice(null)
    setError(null)
  }

  const handleCompleteAndSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selected) return
    setError(null)
    setNotice(null)
    try {
      await opsApi.completeLesson(selected.id, {
        actualMinutes,
        driverId: driverId || selected.learnerId,
        attendance: 'present',
      })
      const list = selected.vehicleType === 'scooter' ? skillsCatalog.scooter : skillsCatalog.car
      await opsApi.submitFeedback(selected.id, {
        topicsCovered: list.slice(0, 3).map((s) => s.label),
        skillRatings: list.map((s) => ({ skillCode: s.code, rating: ratings[s.code] || 3, practised: true })),
        weaknesses,
        feedbackText,
        recommendedNextPractice: nextPractice,
      })
      setNotice(`Lesson ${selected.id} completed and practical progress saved for ${selected.learnerName || selected.learnerId}!`)
      setSelected(null)
      await load()
    } catch (err: any) {
      setError(err.message)
    }
  }

  if (loading) return <Spinner label="Loading assigned lessons..." />

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-navy-900 dark:text-white">Instructor Lesson Completion &amp; Feedback</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Mobile-friendly rating log • Records actual teaching minutes, driver, and skill scores
        </p>
      </div>

      {error && <Alert type="error" message={error} />}
      {notice && <Alert type="success" message={notice} />}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-3">
          <h3 className="text-base font-semibold text-navy-900 dark:text-white">Select a Lesson</h3>
          <div className="space-y-2">
            {lessons.map((l) => (
              <button
                key={l.id}
                onClick={() => openLesson(l)}
                className={`flex w-full items-center justify-between rounded-lg border p-3 text-left transition ${
                  selected?.id === l.id
                    ? 'border-teal-600 bg-teal-50 dark:bg-teal-700/20'
                    : 'border-slate-200 hover:bg-slate-50 dark:border-navy-700 dark:hover:bg-navy-800'
                }`}
              >
                <div>
                  <div className="text-sm font-semibold text-navy-900 dark:text-white">
                    {l.id} • {l.learnerName || l.learnerId}
                  </div>
                  <div className="text-xs text-slate-500">
                    {formatDateIST(l.start)} • {formatTimeIST(l.start)}–{formatTimeIST(l.end)} • {l.vehicleId || 'No vehicle'}
                  </div>
                </div>
                <Badge variant={l.status === 'completed' ? 'navy' : 'teal'}>{l.status}</Badge>
              </button>
            ))}
          </div>
        </Card>

        <Card>
          {!selected ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Tap a lesson on the left to complete it and record practical driving progress.
            </div>
          ) : (
            <form onSubmit={handleCompleteAndSave} className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-navy-900 dark:text-white">
                  {selected.id} — {selected.learnerName}
                </h3>
                <Badge variant="navy">{selected.vehicleType}</Badge>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium">Actual Minutes</label>
                  <input
                    type="number"
                    min={10}
                    max={120}
                    value={actualMinutes}
                    onChange={(e) => setActualMinutes(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Recorded Driver ID</label>
                  <input
                    value={driverId}
                    onChange={(e) => setDriverId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase text-slate-500">
                  {selected.vehicleType === 'scooter' ? 'Scooter Skills (1–5)' : 'Car Skills (1–5)'}
                </div>
                {(selected.vehicleType === 'scooter' ? skillsCatalog.scooter : skillsCatalog.car).map((s) => (
                  <div key={s.code} className="flex items-center justify-between gap-2 text-sm">
                    <span>{s.label}</span>
                    <div className="flex gap-1">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setRatings((prev) => ({ ...prev, [s.code]: n }))}
                          className={`h-7 w-7 rounded-md text-xs font-bold transition ${
                            (ratings[s.code] || 3) === n
                              ? 'bg-teal-600 text-white'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-navy-800 dark:text-slate-300'
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium">Weaknesses / Mistakes</label>
                <input
                  value={weaknesses}
                  onChange={(e) => setWeaknesses(e.target.value)}
                  placeholder="e.g. Reverse parking alignment"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium">Instructor Feedback</label>
                <textarea
                  rows={2}
                  value={feedbackText}
                  onChange={(e) => setFeedbackText(e.target.value)}
                  placeholder="Notes for learner, parent & handover instructor..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium">Recommended Next Practice</label>
                <input
                  value={nextPractice}
                  onChange={(e) => setNextPractice(e.target.value)}
                  placeholder="e.g. Hill start without rollback"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
                />
              </div>

              <Button type="submit" className="w-full">
                <CheckCircle2 className="h-4 w-4" />
                Complete Lesson &amp; Save Feedback
              </Button>
            </form>
          )}
        </Card>
      </div>
    </div>
  )
}
