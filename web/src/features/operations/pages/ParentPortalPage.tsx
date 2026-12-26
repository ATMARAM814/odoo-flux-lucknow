import React, { useEffect, useState } from 'react'
import { opsApi } from '../api'
import type { Learner } from '../types'
import { ProgressDashboardPage } from './ProgressDashboardPage'
import { Alert, Spinner } from '../../../shared/ui'

export const ParentPortalPage: React.FC = () => {
  const [linked, setLinked] = useState<Learner[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const load = async () => {
      try {
        const list = await opsApi.listLearners()
        setLinked(list)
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
    return <Alert type="info" message="No verified learner is linked to this parent account." />
  }

  return <ProgressDashboardPage learnerIdOverride={linked[0].id} readOnlyParent />
}
