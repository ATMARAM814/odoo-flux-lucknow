import { CalendarDays } from 'lucide-react';
import { Card, PageHeader } from '../../shared/components/ui';

export function OperationsPlaceholder() {
  return (
    <div>
      <PageHeader title="Operations & Scheduling Module" subtitle="Owned by Rutraj (branch feat/operations-v2)" />
      <Card className="p-8 text-center">
        <CalendarDays className="mx-auto h-10 w-10 text-teal-600 mb-3" />
        <h2 className="text-base font-semibold text-navy-900 dark:text-white">Placeholder Route</h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 max-w-lg mx-auto">
          Instructors, scheduling, bookings, lesson completion, practical driving progress, and parent portal
          will be mounted here when Rutraj merges <code className="px-1 py-0.5 rounded bg-slate-100 dark:bg-navy-800">feat/operations-v2</code>.
        </p>
      </Card>
    </div>
  );
}
