import React, { useEffect, useState } from 'react'
import { Calendar, Car, CheckCircle2, ClipboardList, MapPin, Phone, Users, X } from 'lucide-react'
import { opsApi } from '../api'
import { Alert, Badge, Card, Spinner, formatDateIST, formatTimeIST } from '../../../shared/ui'

interface StudentEntry {
  learner: {
    id: string
    name: string
    phone?: string
    pickup?: string
    documentStatus?: string
    hasLL?: boolean
  }
  status: 'current' | 'past'
  upcomingLessons: any[]
  completedLessons: any[]
  feedbackWritten: any[]
  lastVehicleId?: string | null
}

export const InstructorDashboardPage: React.FC = () => {
  const [data, setData] = useState<any>(null)
  const [selectedStudent, setSelectedStudent] = useState<StudentEntry | null>(null)
  const [filterTab, setFilterTab] = useState<'all' | 'current' | 'past'>('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const load = async () => {
      setLoading(true)
      setError(null)
      try {
        const res = await opsApi.getInstructorDashboard()
        setData(res)
      } catch (err: any) {
        setError(err.message)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [])

  if (loading) return <Spinner label="Loading your dashboard..." />
  if (error) return <Alert type="error" message={error} />
  if (!data) return null

  const students: StudentEntry[] = (data.students || []).filter((s: StudentEntry) =>
    filterTab === 'all' ? true : s.status === filterTab,
  )

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-navy-900 dark:text-white">
          Welcome, {data.instructor.name}
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Your current &amp; past students, upcoming lessons, running vehicle(s), and feedback written
        </p>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Current Students</span>
            <Users className="h-4 w-4 text-teal-600" />
          </div>
          <div className="mt-1 text-2xl font-bold text-navy-900 dark:text-white">
            {data.stats.currentStudentsCount}
          </div>
          <div className="text-[11px] text-teal-600">{data.stats.upcomingLessonsCount} upcoming lesson(s)</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Past Students Taught</span>
            <CheckCircle2 className="h-4 w-4 text-navy-700" />
          </div>
          <div className="mt-1 text-2xl font-bold text-navy-900 dark:text-white">
            {data.stats.pastStudentsCount}
          </div>
          <div className="text-[11px] text-slate-500">{data.stats.completedLessonsCount} completed lesson(s)</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Feedback Written</span>
            <ClipboardList className="h-4 w-4 text-teal-600" />
          </div>
          <div className="mt-1 text-2xl font-bold text-teal-600">
            {data.stats.feedbackWrittenCount}
          </div>
          <div className="text-[11px] text-slate-500">Click a student to view</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>My Running Vehicle(s)</span>
            <Car className="h-4 w-4 text-navy-700" />
          </div>
          <div className="mt-1 text-lg font-bold text-navy-900 dark:text-white">
            {data.runningVehicles.length > 0
              ? data.runningVehicles.map((v: any) => v.id).join(', ')
              : 'None'}
          </div>
          <div className="truncate text-[11px] text-slate-500">
            {data.runningVehicles[0]?.label || 'Assigned vehicle only'}
          </div>
        </Card>
      </div>

      {/* Upcoming Lessons */}
      <Card className="space-y-3">
        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4 text-teal-600" />
          <h3 className="text-base font-semibold text-navy-900 dark:text-white">Upcoming Lessons</h3>
        </div>
        {data.upcomingLessons.length === 0 ? (
          <p className="py-4 text-sm text-slate-500">No upcoming lessons assigned.</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {data.upcomingLessons.map((l: any) => {
              const stu = data.students.find((s: StudentEntry) => s.learner.id === l.learnerId)
              return (
                <button
                  key={l.id}
                  onClick={() => stu && setSelectedStudent(stu)}
                  className="flex flex-col gap-2 rounded-xl border border-slate-200 p-4 text-left transition hover:border-teal-500 hover:bg-teal-50/30 dark:border-navy-700 dark:hover:bg-navy-800/70"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-navy-900 dark:text-white">
                      {l.learnerName || l.learnerId} <span className="font-mono text-xs text-slate-400">({l.learnerId})</span>
                    </span>
                    <Badge variant="teal">{l.kind}</Badge>
                  </div>
                  <div className="text-xs font-medium text-teal-700 dark:text-teal-300">
                    {formatDateIST(l.start)} • {formatTimeIST(l.start)}–{formatTimeIST(l.end)} • Vehicle {l.vehicleId || '—'}
                  </div>
                  {l.pickup && (
                    <div className="flex items-center gap-1 text-xs text-slate-500">
                      <MapPin className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{l.pickup}</span>
                    </div>
                  )}
                  <span className="text-[11px] font-medium text-slate-400">Click to view student info &amp; feedback →</span>
                </button>
              )
            })}
          </div>
        )}
      </Card>

      {/* Students Taught (Current & Past) */}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-semibold text-navy-900 dark:text-white">
            Students Taught (Click for Details &amp; Feedback)
          </h3>
          <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 dark:border-navy-700 dark:bg-navy-900">
            {(['all', 'current', 'past'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setFilterTab(tab)}
                className={`rounded-md px-3 py-1 text-xs font-medium capitalize ${
                  filterTab === tab ? 'bg-teal-600 text-white' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {students.map((s) => (
            <button
              key={s.learner.id}
              onClick={() => setSelectedStudent(s)}
              className="flex flex-col gap-2 rounded-xl border border-slate-200 p-4 text-left transition hover:border-teal-500 hover:shadow-sm dark:border-navy-700 dark:hover:bg-navy-800/70"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold text-navy-900 dark:text-white">{s.learner.name}</div>
                  <div className="font-mono text-xs text-slate-400">{s.learner.id}</div>
                </div>
                <Badge variant={s.status === 'current' ? 'teal' : 'navy'}>{s.status}</Badge>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-slate-500">
                <Phone className="h-3.5 w-3.5" />
                <span>{s.learner.phone || '—'}</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-slate-50 p-2 text-center text-[11px] dark:bg-navy-800">
                <div>
                  <div className="font-bold text-navy-900 dark:text-white">{s.upcomingLessons.length}</div>
                  <div className="text-slate-500">Upcoming</div>
                </div>
                <div>
                  <div className="font-bold text-teal-600">{s.completedLessons.length}</div>
                  <div className="text-slate-500">Done</div>
                </div>
                <div>
                  <div className="font-bold text-navy-900 dark:text-white">{s.feedbackWritten.length}</div>
                  <div className="text-slate-500">Feedback</div>
                </div>
              </div>
            </button>
          ))}
        </div>
      </Card>

      {/* Student Detail & Feedback Modal */}
      {selectedStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-navy-700 dark:bg-navy-900">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-navy-700">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-bold text-navy-900 dark:text-white">
                    {selectedStudent.learner.name}
                  </h3>
                  <Badge variant={selectedStudent.status === 'current' ? 'teal' : 'navy'}>
                    {selectedStudent.status}
                  </Badge>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  ID: <span className="font-mono">{selectedStudent.learner.id}</span> • Phone: {selectedStudent.learner.phone || '—'}
                </p>
                {selectedStudent.learner.pickup && (
                  <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                    <MapPin className="h-3.5 w-3.5" /> Pickup: {selectedStudent.learner.pickup}
                  </p>
                )}
              </div>
              <button onClick={() => setSelectedStudent(null)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-navy-800">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {/* Upcoming Lessons for this student */}
              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase text-slate-500">
                  Upcoming Lessons ({selectedStudent.upcomingLessons.length})
                </h4>
                {selectedStudent.upcomingLessons.length === 0 ? (
                  <p className="text-xs text-slate-400">No upcoming lessons.</p>
                ) : (
                  <div className="space-y-2">
                    {selectedStudent.upcomingLessons.map((l) => (
                      <div key={l.id} className="rounded-lg border border-teal-200 bg-teal-50/50 p-3 text-xs dark:border-teal-800/60 dark:bg-teal-900/20">
                        <div className="font-semibold text-navy-900 dark:text-white">
                          {l.id} • {formatDateIST(l.start)} {formatTimeIST(l.start)}–{formatTimeIST(l.end)} • Vehicle {l.vehicleId || '—'}
                        </div>
                        {l.notes && <div className="mt-0.5 text-slate-600 dark:text-slate-300">{l.notes}</div>}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Feedback written by instructor for this student */}
              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase text-slate-500">
                  Feedback You Wrote ({selectedStudent.feedbackWritten.length})
                </h4>
                {selectedStudent.feedbackWritten.length === 0 ? (
                  <p className="text-xs text-slate-400">No feedback written for this student yet.</p>
                ) : (
                  <div className="space-y-3">
                    {selectedStudent.feedbackWritten.map((fb) => (
                      <div key={fb.id} className="space-y-2 rounded-lg border border-slate-200 p-3 text-sm dark:border-navy-700">
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-xs font-bold text-teal-700 dark:text-teal-300">
                            Lesson {fb.lessonId}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {fb.topicsCovered?.join(', ')}
                          </span>
                        </div>
                        {fb.feedbackText && <p className="text-slate-700 dark:text-slate-200">{fb.feedbackText}</p>}
                        <div className="grid gap-2 text-xs sm:grid-cols-2">
                          {fb.strengths && (
                            <div className="rounded bg-teal-50 px-2.5 py-1.5 text-teal-800 dark:bg-teal-900/20 dark:text-teal-200">
                              <strong>Strengths:</strong> {fb.strengths}
                            </div>
                          )}
                          {fb.weaknesses && (
                            <div className="rounded bg-rose-50 px-2.5 py-1.5 text-rose-800 dark:bg-rose-900/20 dark:text-rose-200">
                              <strong>Weaknesses:</strong> {fb.weaknesses}
                            </div>
                          )}
                        </div>
                        {fb.recommendedNextPractice && (
                          <div className="text-xs text-slate-500">
                            <strong>Next focus:</strong> {fb.recommendedNextPractice}
                          </div>
                        )}
                        {fb.skillRatings?.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {fb.skillRatings.map((sr: any) => (
                              <Badge key={sr.skillCode} variant={sr.rating <= 2 ? 'rose' : sr.rating >= 4 ? 'teal' : 'slate'}>
                                {sr.skillLabel}: {sr.rating}/5
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
