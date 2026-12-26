import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bike,
  Car,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  LogIn,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';

const PACKAGES = [
  {
    title: 'Car Learner',
    badge: 'Four-Wheeler',
    icon: Car,
    summary:
      'Structured practical training in dual-control cars designed for first-time drivers building safe city habits.',
    highlights: [
      'Dual-control hatchback & sedan fleet',
      'Clutch, gear, braking & lane discipline',
      'City traffic, slopes & reverse parking',
      'Progress feedback after every lesson',
    ],
  },
  {
    title: 'Car + Licence',
    badge: 'Complete Track',
    icon: FileCheck2,
    summary:
      'End-to-end driving lessons paired with organised Learner’s Licence (LL) and Permanent Licence (DL) milestone tracking.',
    highlights: [
      'Full practical four-wheeler curriculum',
      'Step-by-step LL & PDL progress tracking',
      'Mock theory & road-sign readiness tests',
      'Timely reminders for key licence dates',
    ],
  },
  {
    title: 'Two-Wheeler',
    badge: 'Scooter',
    icon: Bike,
    summary:
      'Confidence-focused scooter training covering balance, urban manoeuvring, braking control, and defensive riding.',
    highlights: [
      'Well-maintained training scooters',
      'Balance, turning & figure-eight control',
      'Intersection awareness & road signage',
      'Flexible morning & evening slots',
    ],
  },
  {
    title: 'Refresher',
    badge: 'Skill Upgrade',
    icon: RefreshCw,
    summary:
      'Focused practice sessions for licensed drivers who want to regain comfort on busy roads, highways, or parking.',
    highlights: [
      'Tailored to your specific weak areas',
      'Peak-hour traffic & highway merging',
      'Tight parallel & basement parking drills',
      'Guided by experienced certified trainers',
    ],
  },
];

const FEATURES = [
  {
    icon: ShieldCheck,
    title: 'Dual-Control Safety Fleet',
    desc: 'Every training vehicle is regularly serviced, inspected, and kept road-ready so learners stay safe from day one.',
  },
  {
    icon: Users,
    title: 'Certified Instructors',
    desc: 'Patient, licensed trainers provide structured feedback after every practical session so progress is always clear.',
  },
  {
    icon: ClipboardCheck,
    title: 'Mock Tests & Readiness',
    desc: 'Practice traffic rules, road signs, and theory questions online before heading for your official assessment.',
  },
  {
    icon: FileCheck2,
    title: 'Transparent Licence Tracking',
    desc: 'Follow your Learner’s Licence, 30-day eligibility period, and Driving Licence milestones in one place.',
  },
];

const STEPS = [
  {
    step: '01',
    title: 'Choose Your Package',
    desc: 'Select a four-wheeler, scooter, licence-track, or refresher program that matches your experience level.',
  },
  {
    step: '02',
    title: 'Train With Experts',
    desc: 'Attend scheduled practical sessions in dual-control vehicles and review instructor feedback as you improve.',
  },
  {
    step: '03',
    title: 'Prepare & Track Progress',
    desc: 'Complete mock tests and monitor every licence milestone from application through permanent licence issuance.',
  },
];

export function LandingPage() {
  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <a href="#top" className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-600 text-sm font-extrabold tracking-tight text-white shadow-sm">
              FG
            </div>
            <div className="leading-tight">
              <div className="text-base font-bold text-[#0f1f38]">FirstGear</div>
              <div className="text-[11px] font-medium text-slate-500">Driving School · Pune</div>
            </div>
          </a>

          <nav className="hidden items-center gap-7 text-sm font-medium text-slate-600 md:flex">
            <a href="#packages" className="transition hover:text-teal-600">
              Packages
            </a>
            <a href="#why-firstgear" className="transition hover:text-teal-600">
              Why FirstGear
            </a>
            <a href="#how-it-works" className="transition hover:text-teal-600">
              How It Works
            </a>
          </nav>

          <Link
            to="/login"
            className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-700"
          >
            <LogIn className="h-4 w-4" />
            Login
          </Link>
        </div>
      </header>

      {/* Hero Section */}
      <section id="top" className="relative overflow-hidden bg-[#0f1f38] text-white">
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-teal-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-24 h-80 w-80 rounded-full bg-sky-500/15 blur-3xl" />

        <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-6 py-20 lg:grid-cols-2 lg:py-28">
          <div className="space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-teal-400/30 bg-teal-500/10 px-3.5 py-1 text-xs font-semibold text-teal-200">
              <ShieldCheck className="h-3.5 w-3.5" />
              Structured Driving Education · Pune Branch
            </div>

            <h1 className="text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
              Learn to drive safely, confidently, and the right way.
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg">
              FirstGear brings together certified instructors, dual-control cars and scooters, mock
              theory readiness, and end-to-end licence progress tracking in one modern driving school.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <a
                href="#packages"
                className="inline-flex items-center gap-2 rounded-lg bg-teal-500 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-600"
              >
                Explore Packages
                <ArrowRight className="h-4 w-4" />
              </a>
              <Link
                to="/login"
                className="inline-flex items-center gap-2 rounded-lg border border-white/20 bg-white/10 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/20"
              >
                Student &amp; Staff Login
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-sm">
              <Car className="mb-3 h-7 w-7 text-teal-300" />
              <h3 className="text-sm font-bold text-white">Dual-Control Vehicles</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                Modern cars and scooters maintained on regular service schedules for safer practical lessons.
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-sm">
              <ClipboardCheck className="mb-3 h-7 w-7 text-teal-300" />
              <h3 className="text-sm font-bold text-white">Mock Test Practice</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                Prepare with structured traffic rule and road-sign practice tests assigned by our staff.
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-sm">
              <FileCheck2 className="mb-3 h-7 w-7 text-teal-300" />
              <h3 className="text-sm font-bold text-white">Licence Journey Tracking</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                Stay updated on LL validity, 30-day PDL eligibility, and final driving licence status.
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-sm">
              <Users className="mb-3 h-7 w-7 text-teal-300" />
              <h3 className="text-sm font-bold text-white">Dedicated Portals</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                Connected dashboards for learners, parents, instructors, office staff, and school leadership.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Packages Section (Content only — no prices) */}
      <section id="packages" className="bg-slate-50 py-20">
        <div className="mx-auto max-w-7xl px-6">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-xs font-bold uppercase tracking-widest text-teal-600">
              Training Programs
            </span>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-[#0f1f38] sm:text-4xl">
              Packages built for every stage of driving
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
              Whether you are holding the steering wheel for the first time or sharpening your city
              skills, choose a program tailored to your goal. Contact our Pune branch office for
              current batch availability and details.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
            {PACKAGES.map((pkg) => {
              const Icon = pkg.icon;
              return (
                <div
                  key={pkg.title}
                  className="flex flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
                      {pkg.badge}
                    </span>
                  </div>

                  <h3 className="mt-5 text-lg font-bold text-[#0f1f38]">{pkg.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{pkg.summary}</p>

                  <ul className="mt-5 flex-1 space-y-2.5 border-t border-slate-100 pt-4">
                    {pkg.highlights.map((item) => (
                      <li key={item} className="flex items-start gap-2 text-xs text-slate-700">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Why FirstGear */}
      <section id="why-firstgear" className="bg-white py-20">
        <div className="mx-auto max-w-7xl px-6">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-xs font-bold uppercase tracking-widest text-teal-600">
              Why FirstGear
            </span>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-[#0f1f38] sm:text-4xl">
              Everything learners need in one driving school
            </h2>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((f) => {
              const Icon = f.icon;
              return (
                <div
                  key={f.title}
                  className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-6"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0f1f38] text-white">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-base font-bold text-[#0f1f38]">{f.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{f.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="border-t border-slate-200 bg-slate-50 py-20">
        <div className="mx-auto max-w-7xl px-6">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-xs font-bold uppercase tracking-widest text-teal-600">
              How It Works
            </span>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-[#0f1f38] sm:text-4xl">
              Three simple steps to hit the road
            </h2>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
            {STEPS.map((s) => (
              <div
                key={s.step}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
              >
                <div className="text-3xl font-extrabold text-teal-600/90">{s.step}</div>
                <h3 className="mt-3 text-lg font-bold text-[#0f1f38]">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{s.desc}</p>
              </div>
            ))}
          </div>

          <div className="mt-12 rounded-2xl bg-[#0f1f38] px-8 py-10 text-center text-white sm:flex sm:items-center sm:justify-between sm:text-left">
            <div>
              <h3 className="text-xl font-bold">Already enrolled with FirstGear?</h3>
              <p className="mt-1 text-sm text-slate-300">
                Sign in to view your schedule, feedback, mock tests, documents, and licence status.
              </p>
            </div>
            <Link
              to="/login"
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-teal-500 px-5 py-3 text-sm font-semibold text-white transition hover:bg-teal-600 sm:mt-0"
            >
              <LogIn className="h-4 w-4" />
              Go to Login
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-6 py-8 text-xs text-slate-500 sm:flex-row">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-teal-600 text-[10px] font-bold text-white">
              FG
            </div>
            <span className="font-semibold text-[#0f1f38]">FirstGear Driving School</span>
            <span>· Pune Branch</span>
          </div>
          <div className="flex items-center gap-5">
            <a href="#packages" className="hover:text-teal-600">
              Packages
            </a>
            <a href="#why-firstgear" className="hover:text-teal-600">
              Why FirstGear
            </a>
            <Link to="/login" className="font-semibold text-teal-600 hover:text-teal-700">
              Login
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
