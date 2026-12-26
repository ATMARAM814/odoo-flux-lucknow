import React, { useState } from 'react';
import { MessageSquare, Phone, Star } from 'lucide-react';
import { useAuth } from '../../../shared/auth';

export function StudentSupportPage() {
  const { user } = useAuth();
  const [rating, setRating] = useState(5);
  const [topic, setTopic] = useState('course_feedback');
  const [message, setMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim()) return;
    setSubmitted(true);
    setMessage('');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-navy-900 dark:text-white">Feedback & Support</h1>
        <p className="text-sm text-slate-500">Share feedback about your lessons or reach the FirstGear Pune front desk.</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-navy-800 dark:bg-navy-900 lg:col-span-2 space-y-4"
        >
          <h2 className="flex items-center gap-2 text-sm font-semibold text-navy-900 dark:text-white">
            <MessageSquare className="h-4 w-4 text-teal-600" /> Submit Feedback or Support Request
          </h2>

          {submitted && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-700">
              Thank you, {user?.name}! Your feedback has been noted by our office team.
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Topic</label>
            <select
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
            >
              <option value="course_feedback">Course Feedback & Review</option>
              <option value="instructor_feedback">Instructor Feedback</option>
              <option value="booking_issue">Booking / Scheduling Issue</option>
              <option value="billing_query">Billing / Fee Query</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Experience Rating</label>
            <div className="flex gap-1.5">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setRating(n)}
                  className={`rounded-lg border p-2 ${n <= rating ? 'border-teal-600 bg-teal-50 text-teal-600' : 'border-slate-200 text-slate-300'}`}
                >
                  <Star className="h-4 w-4 fill-current" />
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Message</label>
            <textarea
              rows={4}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Write your feedback or describe the issue..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-800"
            />
          </div>

          <button type="submit" className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700">
            Submit
          </button>
        </form>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-navy-800 dark:bg-navy-900 space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-navy-900 dark:text-white">
            <Phone className="h-4 w-4 text-teal-600" /> Contact FirstGear
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            <strong>Address:</strong> FC Road, Shivajinagar, Pune 411004
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            <strong>Hours:</strong> 6:00 AM – 8:00 PM (Mon – Sun)
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            <strong>Phone:</strong> +91 98220 00001
          </p>
        </div>
      </div>
    </div>
  );
}
