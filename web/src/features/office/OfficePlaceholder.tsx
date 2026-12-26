import { Building2 } from 'lucide-react';
import { Card, PageHeader } from '../../shared/components/ui';

export function OfficePlaceholder() {
  return (
    <div>
      <PageHeader title="Office & Billing Module" subtitle="Owned by Atharv (branch feat/office-v2)" />
      <Card className="p-8 text-center">
        <Building2 className="mx-auto h-10 w-10 text-teal-600 mb-3" />
        <h2 className="text-base font-semibold text-navy-900 dark:text-white">Placeholder Route</h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 max-w-lg mx-auto">
          Admissions, enrollments, documents, billing, payments, payroll, and analytics will be mounted here
          when Atharv merges <code className="px-1 py-0.5 rounded bg-slate-100 dark:bg-navy-800">feat/office-v2</code>.
        </p>
      </Card>
    </div>
  );
}
