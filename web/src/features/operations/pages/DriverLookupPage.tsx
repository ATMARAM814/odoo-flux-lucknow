import React, { useEffect, useState } from 'react'
import { Search } from 'lucide-react'
import { opsApi } from '../api'
import { Alert, Badge, Button, Card } from '../../../shared/ui'

export const DriverLookupPage: React.FC = () => {
  const [vehicleId, setVehicleId] = useState('V07')
  const [timestamp, setTimestamp] = useState('')
  const [result, setResult] = useState<any>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    opsApi.getMeta().then((m) => {
      setTimestamp(`${m.demoDate}T07:15:00+05:30`)
    })
  }, [])

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setResult(null)
    try {
      const res = await opsApi.driverLookup({ vehicleId, timestamp })
      setResult(res)
    } catch (err: any) {
      setError(err.message)
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-navy-900 dark:text-white">Actual Driver Lookup</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Vehicle + timestamp lookup API for Shantanu&apos;s traffic fine attribution module
        </p>
      </div>

      <Card>
        <form onSubmit={handleLookup} className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium">Vehicle ID</label>
            <input
              value={vehicleId}
              onChange={(e) => setVehicleId(e.target.value)}
              placeholder="e.g. V07"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">ISO Timestamp (+05:30)</label>
            <input
              value={timestamp}
              onChange={(e) => setTimestamp(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono dark:border-navy-700 dark:bg-navy-800"
            />
          </div>
          <div className="flex items-end">
            <Button type="submit" className="w-full">
              <Search className="h-4 w-4" />
              Lookup Driver
            </Button>
          </div>
        </form>
      </Card>

      {error && <Alert type="error" message={error} />}

      {result && (
        <Card className="space-y-3">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold">Result Status:</span>
            <Badge variant={result.status === 'matched' ? 'teal' : result.status === 'ambiguous' ? 'amber' : 'rose'}>
              {result.status.toUpperCase()}
            </Badge>
          </div>
          {result.status === 'matched' ? (
            <div className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div><span className="text-xs text-slate-500">Lesson ID</span><div className="font-mono font-bold">{result.lessonId}</div></div>
              <div><span className="text-xs text-slate-500">Learner</span><div className="font-semibold">{result.lesson?.learnerName} ({result.learnerId})</div></div>
              <div><span className="text-xs text-slate-500">Instructor</span><div className="font-semibold">{result.lesson?.instructorName} ({result.instructorId})</div></div>
              <div><span className="text-xs text-slate-500">Recorded Driver</span><div className="font-mono font-bold text-teal-600">{result.driverId}</div></div>
            </div>
          ) : (
            <p className="text-sm text-slate-600 dark:text-slate-300">{result.message}</p>
          )}
        </Card>
      )}
    </div>
  )
}
