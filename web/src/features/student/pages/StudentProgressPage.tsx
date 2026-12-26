import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertCircle, CheckCircle2, TrendingUp } from 'lucide-react';
import { useAuth } from '../../../shared/auth';
import { labelize, studentApi } from '../studentApi';
import type { ProgressResponse } from '../../operations/types';

export function StudentProgressPage() {
  const { user } = useAuth();
  const learnerId = user?.learnerId || '';
  const [progress, setProgress] = useState<ProgressResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!learnerId) return;
    setLoading(true);
    studentApi
      .getProgress(learnerId)
      .then(setProgress)
      .catch((e: any) => setError(e.message))
      .finally(() => setLoading(false));
  }, [learnerId]);

  if (loading) return <div className="py-12 text-center text-sm text-slate-500">Loading your driving progress...</div>;
  if (error || !progress) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500 dark:border-navy-700 dark:bg-navy-900">
        {error || 'No practical feedback has been recorded yet. Complete a lesson to see your skill ratings.'}
      </div>
    );
  }

  const skills = (progress.skills || []).map((s) => ({
    name: labelize(s.skillLabel || s.skillCode),
    score: Number(s.rating ?? 0),
  }));
  const strengths = skills.filter((s: any) => s.score >= 4);
  const weakSkills = skills.filter((s: any) => s.score > 0 && s.score <= 2);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-navy-900 dark:text-white">Driving Progress</h1>
        <p className="text-sm text-slate-500">
          Practical skill ratings recorded by your instructors. Not an official RTO qualification.
        </p>
      </div>

      {/* Summary cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-navy-800 dark:bg-navy-900">
          <p className="text-xs font-medium text-slate-500">Average Skill Rating</p>
          <p className="mt-1 text-3xl font-bold tabular-nums text-teal-600">
            {progress.averageRating != null ? `${progress.averageRating.toFixed(1)} / 5` : '—'}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">{progress.readiness?.label}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-navy-800 dark:bg-navy-900">
          <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-600">
            <CheckCircle2 className="h-3.5 w-3.5" /> Strong Skills
          </p>
          <p className="mt-1 text-sm font-semibold text-navy-900 dark:text-white">
            {strengths.length ? strengths.map((s: any) => s.name).join(', ') : 'Keep practising!'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-navy-800 dark:bg-navy-900">
          <p className="flex items-center gap-1.5 text-xs font-medium text-amber-600">
            <AlertCircle className="h-3.5 w-3.5" /> Focus Areas
          </p>
          <p className="mt-1 text-sm font-semibold text-navy-900 dark:text-white">
            {weakSkills.length ? weakSkills.map((s: any) => s.name).join(', ') : 'No weak areas flagged'}
          </p>
        </div>
      </div>

      {/* Skill Chart */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-navy-800 dark:bg-navy-900">
        <h2 className="mb-4 flex items-center gap-2 text-base font-semibold text-navy-900 dark:text-white">
          <TrendingUp className="h-4 w-4 text-teal-600" /> Skill Ratings (out of 5)
        </h2>
        {skills.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">No skill ratings yet.</div>
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={skills} margin={{ top: 8, right: 16, left: -12, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} angle={-15} textAnchor="end" />
                <YAxis domain={[0, 5]} ticks={[1, 2, 3, 4, 5]} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="score" fill="#0a8081" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}
