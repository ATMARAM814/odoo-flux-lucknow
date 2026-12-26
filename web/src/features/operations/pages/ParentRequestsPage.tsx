import React, { useEffect, useState } from 'react'
import { Check, UserCheck, UserPlus, X } from 'lucide-react'
import { apiRequest } from '../../../shared/api'
import { Alert, Badge, Button, Card, Spinner } from '../../../shared/ui'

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

export const ParentRequestsPage: React.FC = () => {
  const [links, setLinks] = useState<ParentLinkItem[]>([])
  const [actingId, setActingId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await apiRequest<ParentLinkItem[]>('/office/parent-links')
      setLinks(res)
    } catch (err: any) {
      setError(err.message || 'Failed to load connection requests')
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
          ? `Connected to ${link.learnerName || link.learnerId}. You can now view their progress, documents, and licence tracker.`
          : `Declined connection request from ${link.learnerName || link.learnerId}.`,
      )
      await load()
    } catch (err: any) {
      setError(err.message || 'Action failed')
    } finally {
      setActingId(null)
    }
  }

  if (loading) return <Spinner label="Loading child connection requests..." />

  const pending = links.filter((l) => !l.verified)
  const connected = links.filter((l) => l.verified)

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-navy-900 dark:text-white">Child Connection Requests</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Review and accept connection requests sent by your child to access their driving progress, documents, and licence tracker.
        </p>
      </div>

      {error && <Alert type="error" message={error} />}
      {notice && <Alert type="success" message={notice} />}

      <Card className="space-y-3 p-5">
        <div className="flex items-center gap-2">
          <UserPlus className="h-4 w-4 text-teal-600" />
          <h3 className="text-sm font-semibold text-navy-900 dark:text-white">
            Pending Requests ({pending.length})
          </h3>
        </div>

        {pending.length === 0 ? (
          <p className="text-sm text-slate-500">
            No pending requests. Ask your child to search your name in Student Portal → Connect Parent and send a request.
          </p>
        ) : (
          <div className="space-y-2.5">
            {pending.map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 px-4 py-3 dark:border-navy-700"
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
                  <Button size="sm" disabled={actingId === req.id} onClick={() => handleDecision(req, true)}>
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
        )}
      </Card>

      <Card className="space-y-3 p-5">
        <div className="flex items-center gap-2">
          <UserCheck className="h-4 w-4 text-emerald-600" />
          <h3 className="text-sm font-semibold text-navy-900 dark:text-white">
            Connected Children ({connected.length})
          </h3>
        </div>

        {connected.length === 0 ? (
          <p className="text-sm text-slate-500">No children connected yet.</p>
        ) : (
          <div className="space-y-2">
            {connected.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-4 py-2.5 text-sm dark:border-navy-700"
              >
                <div>
                  <p className="font-semibold text-navy-900 dark:text-white">
                    {item.learnerName || item.learnerId}{' '}
                    <span className="text-xs font-normal text-slate-500">({item.learnerId})</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    {item.relationshipLabel}
                    {item.learnerEmail ? ` · ${item.learnerEmail}` : ''}
                  </p>
                </div>
                <Badge variant="teal">Connected</Badge>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
