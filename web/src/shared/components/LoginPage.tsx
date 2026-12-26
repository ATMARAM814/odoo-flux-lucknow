import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Car, ShieldCheck } from 'lucide-react';
import { useAuth } from '../auth';
import { apiRequest } from '../api';
import { DemoAccount, ROLE_LABELS } from '../types';
import { Button, Card, ErrorBanner, Input } from './ui';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('admin@firstgear.in');
  const [password, setPassword] = useState('password123');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [demos, setDemos] = useState<DemoAccount[]>([]);

  useEffect(() => {
    apiRequest<DemoAccount[]>('/auth/demo-accounts')
      .then(setDemos)
      .catch(() => setDemos([]));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email, password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50 dark:bg-navy-950">
      <div className="lg:w-1/2 bg-navy-900 text-white p-8 lg:p-16 flex flex-col justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-600 font-bold text-lg">
            FG
          </div>
          <div>
            <p className="text-xl font-bold leading-tight">FirstGear</p>
            <p className="text-xs text-navy-300">Driving School Management System · Pune</p>
          </div>
        </div>
        <div className="my-12 max-w-md space-y-4">
          <h1 className="text-3xl lg:text-4xl font-bold leading-tight">
            The digital backbone for modern driving schools.
          </h1>
          <p className="text-navy-200 text-sm leading-relaxed">
            Unified ERP managing 12 dual-control cars, 6 scooters, maintenance, breakdowns, traffic fines,
            learner&apos;s licence workflows, RTO test scheduling, mock tests, and smart reminders.
          </p>
          <div className="flex items-center gap-4 pt-2 text-xs text-teal-300">
            <span className="flex items-center gap-1.5"><Car className="h-4 w-4" /> 18 Fleet Vehicles</span>
            <span className="flex items-center gap-1.5"><ShieldCheck className="h-4 w-4" /> Role-Based JWT Auth</span>
          </div>
        </div>
        <p className="text-xs text-navy-400">FirstGear Driving School ERP · Pune</p>
      </div>

      <div className="flex-1 flex items-center justify-center p-6 lg:p-12">
        <Card className="w-full max-w-md p-6 lg:p-8 space-y-6">
          <div>
            <h2 className="text-xl font-bold text-navy-900 dark:text-white">Sign in to FirstGear</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Use any synthetic demo account below.</p>
          </div>

          {error && <ErrorBanner message={error} />}

          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label="Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <Input
              label="Password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <Button type="submit" loading={loading} className="w-full">
              Sign in
            </Button>
          </form>

          {demos.length > 0 && (
            <div className="border-t border-slate-200 dark:border-navy-800 pt-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
                Quick-fill demo accounts (password: password123)
              </p>
              <div className="grid grid-cols-2 gap-2">
                {demos.map((d) => (
                  <button
                    key={d.email}
                    type="button"
                    onClick={() => {
                      setEmail(d.email);
                      setPassword('password123');
                    }}
                    className="rounded-lg border border-slate-200 dark:border-navy-700 p-2 text-left hover:border-teal-500 hover:bg-teal-50/50 dark:hover:bg-navy-800 transition"
                  >
                    <p className="text-xs font-semibold text-navy-900 dark:text-white truncate">{ROLE_LABELS[d.role]}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{d.name}</p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
