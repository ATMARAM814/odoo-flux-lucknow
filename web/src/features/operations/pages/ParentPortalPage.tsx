import React, { useEffect, useState } from 'react'
import { Check, UserPlus, X } from 'lucide-react'
import { opsApi } from '../api'
import { apiRequest } from '../../../shared/api'
import type { Learner } from '../types'
import { ProgressDashboardPage } from './ProgressDashboardPage'
import { Alert, Button, Card, Spinner } from '../../../shared/ui'

interface ParentLinkItem {
  id: string
  parentUserId: string
  learnerId: string
  parentName: string
  relationshipLabel: string
  verified: boolean
  learnerName?: string | null
  learnerEmail?: string | null
  learnerPhone?: string | null
}

export const ParentPortalPage: React.FC = () => {
  const [linked, setLinked] = useState<Learner[]>([])
  const [selectedLearnerId, setSelectedLearnerId] = useState<string>('')
  const [pendingRequests, setPendingRequests] = useState<ParentLinkItem[]>([])
  const [actingId, setActingId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      const [list, links] = await Promise.all([
        opsApi.listLearners(),
        apiRequest<ParentLinkItem[]>('/office/parent-links').catch(() => [] as ParentLinkItem[]),
      ])
      setLinked(list)
      setPendingRequests(links.filter((l) => !l.verified))
      if (list.length > 0 && !list.some((x) => x.id === selectedLearnerId)) {
        setSelectedLearnerId(list[0].id)
      }
    } catch (err: any) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  const handleDecision = async (link: ParentLinkItem, accept: boolean) => {
    setActingId(link.id)
    setError(null)
    setNotice(null)
    try {
      await apiRequest(`/office/parent-links/${link.id}/${accept ? 'accept' : 'reject'}`, { method: 'POST' })
      setNotice(
        accept
          ? `Connected to ${link.learnerName || link.learnerId}. You can now view their driving progress, documents, and licence tracker.`
          : `Declined connection request from ${link.learnerName || link.learnerId}.`,
      )
      await load()
    } catch (err: any) {
      setError(err.message)
    } finally {
      setActingId(null)
    }
  }

  if (loading) return <Spinner label="Verifying linked student..." />

  return (
    <div className="space-y-4">
      {error && <Alert type="error" message={error} />}
      {notice && <Alert type="success" message={notice} />}

      {pendingRequests.length > 0 && (
        <Card className="border-teal-200 bg-teal-50/40 p-4 dark:border-teal-800/60 dark:bg-teal-950/20">
          <div className="mb-3 flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-teal-600" />
            <h3 className="text-sm font-semibold text-navy-900 dark:text-white">
              Child Connection Requests ({pendingRequests.length})
            </h3>
          </div>
          <div className="space-y-2">
            {pendingRequests.map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 dark:border-navy-700 dark:bg-navy-900"
              >
                <div className="text-sm">
                  <p className="font-semibold text-navy-900 dark:text-white">
                    {req.learnerName || req.learnerId}{' '}
                    <span className="text-xs font-normal text-slate-500">({req.learnerId})</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    Relationship: {req.relationshipLabel}
                    {req.learnerEmail ? ` · ${req.learnerEmail}` : ''}
                    {req.learnerPhone ? ` · ${req.learnerPhone}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    disabled={actingId === req.id}
                    onClick={() => handleDecision(req, true)}
                  >
                    <Check className="h-3.5 w-3.5" /> Accept
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={actingId === req.id}
                    onClick={() => handleDecision(req, false)}
                  >
                    <X className="h-3.5 w-3.5" /> Decline
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {linked.length === 0 ? (
        <Alert
          type="info"
          message={
            pendingRequests.length > 0
              ? 'Accept a connection request above to start viewing your child’s progress.'
              : 'No verified student is linked to this parent account yet. Ask your child to search your name in Student Portal → My Profile and send a connection request.'
          }
        />
      ) : (
        <>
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
        </>
      )}
    </div>
  )
}
