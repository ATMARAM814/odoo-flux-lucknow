import { Building2 } from 'lucide-react';
import { Card, PageHeader } from '../../shared/components/ui';

export function OfficePlaceholder() {
  return (
    <div>
      <PageHeader title="Office & Billing" />
      <Card className="p-8 text-center">
        <Building2 className="mx-auto h-10 w-10 text-teal-600 mb-3" />
        <p className="text-sm text-slate-500 dark:text-slate-400">Office & Billing module.</p>
      </Card>
    </div>
  );
}
