import React from 'react'
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react'

export const Card: React.FC<{ className?: string; children: React.ReactNode }> = ({ className = '', children }) => (
  <div className={`rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700/70 dark:bg-navy-900 ${className}`}>
    {children}
  </div>
)

export const Badge: React.FC<{ variant?: 'navy' | 'teal' | 'amber' | 'rose' | 'slate'; children: React.ReactNode }> = ({
  variant = 'slate',
  children,
}) => {
  const styles: Record<string, string> = {
    navy: 'bg-navy-100 text-navy-800 dark:bg-navy-700 dark:text-slate-100',
    teal: 'bg-teal-100 text-teal-700 dark:bg-teal-700/30 dark:text-teal-100',
    amber: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
    rose: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200',
    slate: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  }
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${styles[variant]}`}>{children}</span>
}

export const Button: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' | 'ghost'; size?: 'sm' | 'md' }
> = ({ variant = 'primary', size = 'md', className = '', ...props }) => {
  const variants: Record<string, string> = {
    primary: 'bg-teal-600 text-white hover:bg-teal-700 disabled:bg-teal-300',
    secondary: 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-600 dark:bg-navy-800 dark:text-slate-100 dark:hover:bg-navy-700',
    danger: 'bg-rose-600 text-white hover:bg-rose-700 disabled:bg-rose-300',
    ghost: 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-navy-800',
  }
  const sizes: Record<string, string> = {
    sm: 'px-3 py-1.5 text-xs',
    md: 'px-4 py-2 text-sm',
  }
  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition focus:outline-none focus:ring-2 focus:ring-teal-500/40 disabled:cursor-not-allowed ${variants[variant]} ${sizes[size]} ${className}`}
    />
  )
}

export const Alert: React.FC<{ type?: 'error' | 'success' | 'info'; message: string }> = ({ type = 'error', message }) => {
  if (type === 'success') {
    return (
      <div className="flex items-start gap-2 rounded-lg border border-teal-200 bg-teal-50 p-3 text-sm text-teal-800 dark:border-teal-700/60 dark:bg-teal-700/20 dark:text-teal-100">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{message}</span>
      </div>
    )
  }
  if (type === 'info') {
    return (
      <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700 dark:border-slate-700 dark:bg-navy-800 dark:text-slate-200">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
        <span>{message}</span>
      </div>
    )
  }
  return (
    <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-800/60 dark:bg-rose-900/20 dark:text-rose-200">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{message}</span>
    </div>
  )
}

export const Spinner: React.FC<{ label?: string }> = ({ label = 'Loading...' }) => (
  <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500 dark:text-slate-400">
    <Loader2 className="h-5 w-5 animate-spin text-teal-600" />
    <span>{label}</span>
  </div>
)

export function formatPaise(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
}

export function formatTimeIST(iso: string): string {
  if (!iso) return ''
  const match = iso.match(/T(\d{2}:\d{2})/)
  return match ? match[1] : iso
}

export function formatDateIST(iso: string): string {
  if (!iso) return ''
  return iso.slice(0, 10)
}
