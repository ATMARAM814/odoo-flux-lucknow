import React, { useEffect, useState } from 'react'
import { opsApi } from '../api'
import type { Learner } from '../types'
import { ProgressDashboardPage } from './ProgressDashboardPage'
import { Alert, Spinner } from '../../../shared/ui'

export const ParentPortalPage: React.FC = () => {
  const [linked, setLinked] = useState<Learner[]>([])
  const [selectedLearnerId, setSelectedLearnerId] = useState<string>('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const load = async () => {
      try {
        const list = await opsApi.listLearners()
        setLinked(list)
        if (list.length > 0) setSelectedLearnerId(list[0].id)
      } catch (err: any) {
        setError(err.message)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [])

  if (loading) return <Spinner label="Verifying linked student..." />
  if (error) return <Alert type="error" message={error} />
  if (linked.length === 0) {
    return (
      <Alert
        type="info"
        message="No verified student is linked to this parent account yet. Check Child Requests in the sidebar to accept a request from your child."
      />
    )
  }

  return (
    <div className="space-y-4">
      {linked.length > 1 && (
        <div className="flex items-center gap-2">
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Viewing Child:</label>
          <select
            value={selectedLearnerId}
            onChange={(e) => setSelectedLearnerId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-navy-700 dark:bg-navy-900"
          >
            {linked.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name} ({l.id})
              </option>
            ))}
          </select>
        </div>
      )}
      <ProgressDashboardPage learnerIdOverride={selectedLearnerId || linked[0].id} readOnlyParent />
    </div>
  )
}
