import { useEffect, useState } from 'react';
import { Bell, CheckCheck, CheckCircle2 } from 'lucide-react';
import { apiRequest } from '../../../shared/api';
import { formatDateTime } from '../../../shared/types';
import { Badge, Button, Card, ErrorBanner, LoadingState, PageHeader } from '../../../shared/components/ui';
import { useToast } from '../../../shared/components/Toast';

interface AlertItem {
  id: string;
  dedupeKey: string;
  notificationType: string;
  title: string;
  message: string;
  dueAt: string;
  isRead: boolean;
}

export function NotificationsPage({ onUnreadChange }: { onUnreadChange?: () => void }) {
  const toast = useToast();
  const [items, setItems] = useState<AlertItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      setItems(await apiRequest<AlertItem[]>('/support/alerts'));
      onUnreadChange?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load notifications');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const markRead = async (id: string) => {
    try {
      await apiRequest(`/support/alerts/${id}/read`, { method: 'PATCH' });
      load();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : 'Failed to mark read', 'error');
    }
  };

  const markAllRead = async () => {
    try {
      await apiRequest('/support/alerts/mark-all-read', { method: 'POST' });
      toast.push('All notifications marked read', 'success');
      load();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : 'Failed to update', 'error');
    }
  };

  const unread = items.filter((x) => !x.isRead).length;

  return (
    <div>
      <PageHeader
        title="Notifications & Reminders"
        subtitle={`Privacy-filtered in-app alerts with deduplication and cancellation by key (${unread} unread)`}
        actions={
          unread > 0 && (
            <Button variant="outline" onClick={markAllRead}>
              <CheckCheck className="h-4 w-4" /> Mark All Read
            </Button>
          )
        }
      />

      {error && <div className="mb-4"><ErrorBanner message={error} onRetry={load} /></div>}
      {loading ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <Card className="p-8 text-center text-sm text-slate-500">
          <Bell className="mx-auto h-8 w-8 text-slate-300 mb-2" />
          No notifications yet. Breakdowns, expiring documents, maintenance, and RTO test reminders appear here automatically.
        </Card>
      ) : (
        <div className="space-y-3">
          {items.map((n) => (
            <Card key={n.id} className={`p-4 ${n.isRead ? 'opacity-75' : 'border-l-4 border-l-teal-600'}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Badge tone={n.notificationType.includes('breakdown') || n.notificationType.includes('expiry') ? 'rose' : 'teal'}>
                      {n.notificationType.replace(/_/g, ' ')}
                    </Badge>
                    {!n.isRead && <Badge tone="sky">Unread</Badge>}
                  </div>
                  <h3 className="text-sm font-semibold text-navy-900 dark:text-white">{n.title}</h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300">{n.message}</p>
                  <p className="text-[11px] text-slate-400">Due: {formatDateTime(n.dueAt)} · Key: <code>{n.dedupeKey}</code></p>
                </div>
                {!n.isRead && (
                  <Button size="sm" variant="outline" onClick={() => markRead(n.id)}>
                    <CheckCircle2 className="h-3.5 w-3.5" /> Mark Read
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
