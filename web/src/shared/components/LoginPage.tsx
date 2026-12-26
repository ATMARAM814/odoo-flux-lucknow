import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Car, ShieldCheck } from 'lucide-react';
import { useAuth } from '../auth';
import { ApiError } from '../api';
import { normalizeEmail, validateEmail, validateIndianPhone } from '../validation';
import { Button, Card, ErrorBanner, Input } from './ui';

export function LoginPage() {
  const { login, register } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<'learner' | 'parent'>('learner');
  const [agreedTerms, setAgreedTerms] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleEmailChange = (value: string) => {
    setEmail(value);
    if (emailError && !validateEmail(value)) {
      setEmailError('');
    }
  };

  const handlePasswordChange = (value: string) => {
    setPassword(value);
    if (passwordError && value) {
      setPasswordError('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError('');

    const trimmedEmail = normalizeEmail(email);
    const eErr = validateEmail(email, true);
    const pErr = !password ? 'Password is required.' : '';
    setEmailError(eErr);
    setPasswordError(pErr);

    if (eErr || pErr) {
      return;
    }

    if (mode === 'register') {
      if (name.trim().length < 2) {
        setError('Please enter your full name (at least 2 characters).');
        return;
      }
      const phoneErr = validateIndianPhone(phone);
      if (phoneErr) {
        setError(phoneErr);
        return;
      }
      if (password.length < 6) {
        setPasswordError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      if (!agreedTerms) {
        setError('Please agree to the Terms & Conditions to create your account.');
        return;
      }
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        await login(trimmedEmail, password);
      } else {
        await register({
          name: name.trim(),
          email: trimmedEmail,
          password,
          phone: phone.trim() || undefined,
          role,
        });
      }
      navigate('/', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          setError('Incorrect email or password.');
        } else if (err.status === 408) {
          setError('Connection error. Please try again.');
        } else if (err.status >= 500) {
          setError('Unable to sign in. Please try again.');
        } else {
          setError(err.message);
        }
      } else if (err instanceof TypeError) {
        setError('Connection error. Please try again.');
      } else {
        setError(mode === 'login' ? 'Unable to sign in. Please try again.' : 'Account creation failed. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const switchMode = (next: 'login' | 'register') => {
    setMode(next);
    setError('');
    setEmailError('');
    setPasswordError('');
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50 dark:bg-navy-950">
      <div className="lg:w-1/2 bg-navy-900 text-white p-8 lg:p-16 flex flex-col justify-between">
        <div className="flex items-center gap-3">
          <img
            src="/firstgear-icon.png"
            alt="FirstGear"
            className="h-11 w-11 shrink-0 rounded-xl object-contain"
          />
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
            Unified ERP managing dual-control cars, scooters, maintenance, breakdowns, traffic fines,
            learner&apos;s licence workflows, RTO test scheduling, mock tests, and smart reminders.
          </p>
          <div className="flex items-center gap-4 pt-2 text-xs text-teal-300">
            <span className="flex items-center gap-1.5"><Car className="h-4 w-4" /> Fleet Management</span>
            <span className="flex items-center gap-1.5"><ShieldCheck className="h-4 w-4" /> Role-Based JWT Auth</span>
          </div>
        </div>
        <p className="text-xs text-navy-400">FirstGear Driving School ERP · Pune</p>
      </div>

      <div className="flex-1 flex items-center justify-center p-6 lg:p-12">
        <Card className="w-full max-w-md p-6 lg:p-8 space-y-5">
          <div>
            <h2 className="text-xl font-bold text-navy-900 dark:text-white">
              {mode === 'login' ? 'Sign in to FirstGear' : 'Create your FirstGear account'}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              {mode === 'login'
                ? 'Enter your account credentials to continue.'
                : 'Self-register as a Student or Parent account.'}
            </p>
          </div>

          {error && <ErrorBanner message={error} />}

          <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
            {mode === 'register' && (
              <>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Account Type
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {([
                      ['learner', 'Student'],
                      ['parent', 'Parent'],
                    ] as const).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setRole(val)}
                        className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                          role === val
                            ? 'border-teal-600 bg-teal-50 text-teal-700 dark:border-teal-500 dark:bg-teal-950/40 dark:text-teal-300'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-300'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <Input
                  label="Full Name"
                  type="text"
                  placeholder="Enter your full name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
                <Input
                  label="Mobile Number *"
                  type="tel"
                  placeholder="9876543210"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  required
                />
              </>
            )}

            <div>
              <Input
                label="Email"
                type="email"
                placeholder="name@firstgear.in"
                value={email}
                onChange={(e) => handleEmailChange(e.target.value)}
                onBlur={() => setEmailError(validateEmail(email, email.length > 0))}
                className={emailError ? '!border-rose-500 !ring-1 !ring-rose-500 focus:!border-rose-500 focus:!ring-rose-500' : ''}
                aria-invalid={Boolean(emailError)}
                required
              />
              {emailError && (
                <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                  {emailError}
                </p>
              )}
            </div>
            <div>
              <Input
                label="Password"
                type="password"
                placeholder={mode === 'register' ? 'Minimum 6 characters' : 'Enter password'}
                value={password}
                onChange={(e) => handlePasswordChange(e.target.value)}
                className={passwordError ? '!border-rose-500 !ring-1 !ring-rose-500 focus:!border-rose-500 focus:!ring-rose-500' : ''}
                aria-invalid={Boolean(passwordError)}
                required
              />
              {passwordError && (
                <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                  {passwordError}
                </p>
              )}
            </div>

            {mode === 'register' && (
              <>
                <Input
                  label="Confirm Password"
                  type="password"
                  placeholder="Re-enter password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
                <label className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={agreedTerms}
                    onChange={(e) => setAgreedTerms(e.target.checked)}
                    className="mt-0.5"
                    required
                  />
                  <span>I agree to FirstGear&apos;s Terms &amp; Conditions and privacy policy.</span>
                </label>
              </>
            )}

            <Button type="submit" loading={loading} className="w-full">
              {mode === 'login' ? 'Sign in' : 'Create account'}
            </Button>
          </form>

          <div className="border-t border-slate-200 dark:border-navy-800 pt-4 text-center text-sm text-slate-600 dark:text-slate-400">
            {mode === 'login' ? (
              <>
                Don&apos;t have an account?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className="font-semibold text-teal-600 hover:text-teal-700 hover:underline"
                >
                  Create account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="font-semibold text-teal-600 hover:text-teal-700 hover:underline"
                >
                  Sign in
                </button>
              </>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
