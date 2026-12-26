import React, { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { AlertTriangle, CheckCircle2, Info, UserCheck } from 'lucide-react'
import { opsApi } from '../api'
import type { ProgressResponse } from '../types'
import { Alert, Badge, Card, Spinner } from '../../../shared/ui'

export const ProgressDashboardPage: React.FC<{ learnerIdOverride?: string; readOnlyParent?: boolean }> = ({
  learnerIdOverride,
  readOnlyParent = false,
}) => {
  const params = useParams()
  const learnerId = learnerIdOverride || params.learnerId || 'L01'
  const [data, setData] = useState<ProgressResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const load = async () => {
      setLoading(true)
      setError(null)
      try {
        const res = await opsApi.getProgress(learnerId)
        setData(res)
      } catch (err: any) {
        setError(`${err.code || 'ERROR'}: ${err.message}`)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [learnerId])

  if (loading) return <Spinner label="Loading practical driving progress..." />
  if (error) return <Alert type="error" message={error} />
  if (!data) return null

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-navy-900 dark:text-white">
              {readOnlyParent ? 'Parent Progress Portal' : 'Practical Driving Progress'} — {data.learner.name}
            </h2>
            {readOnlyParent && <Badge variant="navy">Read-Only</Badge>}
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Learner {data.learner.id} • Vehicle type: {data.vehicleType} • Course: {data.usage.courseCode || 'Trial'}
          </p>
        </div>
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-900/20 dark:text-amber-200">
          <Info className="mr-1 inline h-3.5 w-3.5" />
          <strong>{data.readiness.label}</strong> — {data.readiness.disclaimer}
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <div className="text-xs text-slate-500">Completed / Total Lessons</div>
          <div className="mt-1 text-2xl font-bold text-navy-900 dark:text-white">
            {data.usage.completedIncluded} / {data.usage.totalIncluded}
          </div>
          <div className="text-[11px] text-teal-600">{data.usage.remaining} remaining</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500">Average Skill Rating</div>
          <div className="mt-1 text-2xl font-bold text-teal-600">{data.averageRating} / 5</div>
          <div className="text-[11px] text-slate-500">Threshold: {data.readiness.threshold}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500">Attendance Rate</div>
          <div className="mt-1 text-2xl font-bold text-navy-900 dark:text-white">{data.attendanceRate}%</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500">Weak Areas (≤ 2/5)</div>
          <div className="mt-1 text-2xl font-bold text-rose-600">{data.weakAreas.length}</div>
          <div className="truncate text-[11px] text-slate-500">
            {data.weakAreas.map((w) => w.skillLabel).join(', ') || 'None'}
          </div>
        </Card>
      </div>

      {/* Handover snapshot */}
      <Card className="border-l-4 border-l-teal-600 bg-teal-50/40 dark:bg-navy-900">
        <div className="flex items-start gap-3">
          <UserCheck className="mt-0.5 h-5 w-5 text-teal-600" />
          <div className="space-y-1 text-sm">
            <div className="font-semibold text-navy-900 dark:text-white">
              Instructor Handover Summary
            </div>
            <p className="text-slate-600 dark:text-slate-300">
              Last instructor: <strong>{data.handoverSummary.lastInstructor || 'N/A'}</strong> •{' '}
              Next focus: <strong>{data.handoverSummary.recommendedNextPractice || 'Standard progression'}</strong>
            </p>
            {data.handoverSummary.weakAreaLabels.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {data.handoverSummary.weakAreaLabels.map((lbl) => (
                  <Badge key={lbl} variant="rose">
                    <AlertTriangle className="mr-1 h-3 w-3" />
                    Needs focus: {lbl}
                  </Badge>
                ))}
              </div>
            )}
          </div>
        </div>
      </Card>

      {/* Charts */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-3">
          <h3 className="text-sm font-semibold text-navy-900 dark:text-white">Latest Skill Ratings (1–5)</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.skills} layout="vertical" margin={{ left: 20, right: 20 }}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                <XAxis type="number" domain={[0, 5]} />
                <YAxis type="category" dataKey="skillLabel" width={125} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="rating" fill="#0d9488" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="space-y-3">
          <h3 className="text-sm font-semibold text-navy-900 dark:text-white">Overall Progress Trend</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.trend}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                <XAxis dataKey="lessonId" tick={{ fontSize: 11 }} />
                <YAxis domain={[1, 5]} />
                <Tooltip />
                <Line type="monotone" dataKey="average" stroke="#1b3556" strokeWidth={2.5} dot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Feedback History */}
      <Card className="space-y-3">
        <h3 className="text-base font-semibold text-navy-900 dark:text-white">Lesson-by-Lesson Feedback History</h3>
        <div className="space-y-3">
          {data.feedbackHistory.map((fb) => (
            <div key={fb.id} className="rounded-lg border border-slate-200 p-4 dark:border-navy-700">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-navy-900 dark:text-white">
                  Lesson {fb.lessonId} • {fb.date}
                </div>
                <div className="text-xs text-slate-500">Instructor: {fb.instructorName}</div>
              </div>
              {fb.feedbackText && <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-300">{fb.feedbackText}</p>}
              <div className="mt-2 grid gap-2 text-xs sm:grid-cols-2">
                {fb.strengths && (
                  <div className="rounded bg-teal-50 px-2.5 py-1.5 text-teal-800 dark:bg-teal-900/20 dark:text-teal-200">
                    <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" /> <strong>Strengths:</strong> {fb.strengths}
                  </div>
                )}
                {fb.weaknesses && (
                  <div className="rounded bg-rose-50 px-2.5 py-1.5 text-rose-800 dark:bg-rose-900/20 dark:text-rose-200">
                    <AlertTriangle className="mr-1 inline h-3.5 w-3.5" /> <strong>Focus:</strong> {fb.weaknesses}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}
