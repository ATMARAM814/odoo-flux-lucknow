import { CalendarDays } from 'lucide-react';
import { Card, PageHeader } from '../../shared/components/ui';

export function OperationsPlaceholder() {
  return (
    <div>
      <PageHeader title="Operations & Scheduling" />
      <Card className="p-8 text-center">
        <CalendarDays className="mx-auto h-10 w-10 text-teal-600 mb-3" />
        <p className="text-sm text-slate-500 dark:text-slate-400">Operations & Scheduling module.</p>
      </Card>
    </div>
  );
}
