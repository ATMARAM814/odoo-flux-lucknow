import { useEffect, useState } from 'react';
import { GraduationCap, Settings } from 'lucide-react';
import { apiRequest } from '../../../shared/api';
import { useAuth } from '../../../shared/auth';
import { formatDate } from '../../../shared/types';
import { Badge, Button, Card, ErrorBanner, Input, LoadingState, PageHeader } from '../../../shared/components/ui';
import { useToast } from '../../../shared/components/Toast';

interface ReadinessLearner {
  learnerId: string;
  learnerName: string;
  status: 'ready' | 'needs_preparation';
  ready: boolean;
  recentScorePercent: number;
  mockBestPercent: number;
  totalMockAttempts: number;
  weakTopics: string[];
  licenceStage: string;
  nextTestDate: string | null;
  practicalProgress: {
    completedRoadLessons: number;
    totalRoadLessons: number;
    weakSkills: string[];
    latestComment: string;
  } | null;
}

export function ReadinessPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [threshold, setThreshold] = useState(80);
  const [newThreshold, setNewThreshold] = useState('80');
  const [learners, setLearners] = useState<ReadinessLearner[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const canConfigure = user?.role === 'admin' || user?.role === 'staff';

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ thresholdPercent: number; learners: ReadinessLearner[] }>('/support/readiness');
      setThreshold(res.thresholdPercent);
      setNewThreshold(String(res.thresholdPercent));
      setLearners(res.learners);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load readiness');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const saveThreshold = async () => {
    try {
      await apiRequest('/support/readiness/threshold', {
        method: 'PATCH',
        body: JSON.stringify({ thresholdPercent: Number(newThreshold) }),
      });
      toast.push(`Readiness rule updated to ${newThreshold}%`, 'success');
      load();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : 'Failed to update threshold', 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Theory Readiness Assessment"
        subtitle={`Configurable school rule (currently ${threshold}%). Practical progress fetched live from Operations without duplication.`}
        actions={
          canConfigure && (
            <div className="flex items-end gap-2">
              <div className="w-24">
                <Input label="Rule (%)" type="number" min={40} max={100} value={newThreshold} onChange={(e) => setNewThreshold(e.target.value)} />
              </div>
              <Button variant="outline" onClick={saveThreshold}><Settings className="h-4 w-4" /> Save</Button>
            </div>
          )
        }
      />

      {error && <div className="mb-4"><ErrorBanner message={error} onRetry={load} /></div>}
      {loading ? (
        <LoadingState />
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {learners.map((l) => (
            <Card key={l.learnerId} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <GraduationCap className="h-5 w-5 text-teal-600" />
                    <h3 className="text-base font-bold text-navy-900 dark:text-white">{l.learnerId} · {l.learnerName}</h3>
                    <Badge tone={l.ready ? 'emerald' : 'amber'}>
                      {l.ready ? 'Ready for Theory Test' : 'Needs More Preparation'}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Licence stage: <b className="capitalize">{l.licenceStage.replace(/_/g, ' ')}</b> · Upcoming test: <b>{formatDate(l.nextTestDate)}</b>
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-2xl font-bold tabular-nums text-navy-900 dark:text-white">{l.recentScorePercent}%</p>
                  <p className="text-xs text-slate-500">Latest · Best {l.mockBestPercent}% ({l.totalMockAttempts} attempts)</p>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3 pt-3 border-t border-slate-200 dark:border-navy-800 text-xs">
                <div>
                  <p className="font-semibold text-slate-700 dark:text-slate-300 mb-1">Weak Theory Topics</p>
                  {l.weakTopics.length === 0 ? (
                    <span className="text-slate-500">{l.totalMockAttempts === 0 ? 'No mock test attempted yet.' : 'No weak topics!'}</span>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">{l.weakTopics.map((t) => <Badge key={t} tone="amber">{t.replace('_', ' ')}</Badge>)}</div>
                  )}
                </div>
                <div>
                  <p className="font-semibold text-slate-700 dark:text-slate-300 mb-1">Practical Progress (from Operations)</p>
                  {l.practicalProgress ? (
                    <div className="space-y-1 text-slate-600 dark:text-slate-300">
                      <p>Road lessons: <b>{l.practicalProgress.completedRoadLessons} / {l.practicalProgress.totalRoadLessons}</b></p>
                      {l.practicalProgress.weakSkills.length > 0 && (
                        <p>Weak skills: {l.practicalProgress.weakSkills.join(', ')}</p>
                      )}
                      <p className="italic text-slate-500">&ldquo;{l.practicalProgress.latestComment}&rdquo;</p>
                    </div>
                  ) : (
                    <span className="text-slate-500">No practical progress returned.</span>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
