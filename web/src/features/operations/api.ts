import { apiRequest } from '../../shared/api'
import type {
  DisruptionEvent,
  Instructor,
  Learner,
  Lesson,
  ProgressResponse,
  SlotItem,
  UsageSummary,
  Vehicle,
} from './types'

export const opsApi = {
  getMeta: () =>
    apiRequest<{
      demoDate: string
      skills: { car: { code: string; label: string }[]; scooter: { code: string; label: string }[] }
    }>('/operations/meta'),

  listLearners: () => apiRequest<Learner[]>('/operations/learners'),
  listVehicles: () => apiRequest<Vehicle[]>('/operations/vehicles'),

  listInstructors: (params?: { vehicleType?: string; gender?: string }) => {
    const qs = new URLSearchParams()
    if (params?.vehicleType) qs.set('vehicleType', params.vehicleType)
    if (params?.gender) qs.set('gender', params.gender)
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return apiRequest<Instructor[]>(`/operations/instructors${suffix}`)
  },

  createInstructor: (body: {
    name: string
    phone: string
    email?: string | null
    gender: 'male' | 'female' | 'other'
    qualifications: string
    experienceYears: number
    vehicleTypes: ('car' | 'scooter')[]
    hourlyRatePaise: number
    bio?: string | null
    shifts?: ('morning' | 'evening')[]
  }) =>
    apiRequest<Instructor>('/operations/instructors', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updateInstructor: (
    instructorId: string,
    body: {
      name?: string
      phone?: string
      email?: string | null
      gender?: 'male' | 'female' | 'other'
      qualifications?: string
      experienceYears?: number
      vehicleTypes?: ('car' | 'scooter')[]
      bio?: string | null
    },
  ) =>
    apiRequest<Instructor>(`/operations/instructors/${instructorId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  getInstructorDashboard: (instructorId?: string) => {
    const suffix = instructorId ? `?instructorId=${encodeURIComponent(instructorId)}` : ''
    return apiRequest<any>(`/operations/instructor-dashboard${suffix}`)
  },

  addLeave: (
    instructorId: string,
    body: { leaveType: 'sick' | 'planned'; start: string; end: string; reason?: string; autoReassign: boolean },
  ) =>
    apiRequest<any>(`/operations/instructors/${instructorId}/leaves`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  endLeave: (instructorId: string, leaveId: string) =>
    apiRequest<Instructor>(`/operations/instructors/${instructorId}/leaves/${encodeURIComponent(leaveId)}/end`, {
      method: 'POST',
    }),

  updateShifts: (
    instructorId: string,
    shifts: { dayOfWeek: number; shiftType: 'morning' | 'evening'; startTime: string; endTime: string; isActive: boolean }[],
  ) =>
    apiRequest<Instructor>(`/operations/instructors/${instructorId}/shifts`, {
      method: 'PUT',
      body: JSON.stringify({ shifts }),
    }),

  getSlots: (params: {
    date: string
    vehicleType: string
    durationMin?: number
    kind?: string
    preferredGender?: string
    learnerId?: string
  }) => {
    const qs = new URLSearchParams()
    qs.set('date', params.date)
    qs.set('vehicleType', params.vehicleType)
    if (params.durationMin) qs.set('durationMin', String(params.durationMin))
    if (params.kind) qs.set('kind', params.kind)
    if (params.preferredGender) qs.set('preferredGender', params.preferredGender)
    if (params.learnerId) qs.set('learnerId', params.learnerId)
    return apiRequest<SlotItem[]>(`/operations/slots?${qs.toString()}`)
  },

  listLessons: (params?: Record<string, string | undefined>) => {
    const qs = new URLSearchParams()
    Object.entries(params || {}).forEach(([k, v]) => {
      if (v) qs.set(k, v)
    })
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return apiRequest<Lesson[]>(`/operations/lessons${suffix}`)
  },

  createBooking: (body: any, idempotencyKey?: string) =>
    apiRequest<Lesson>('/operations/bookings', {
      method: 'POST',
      body: JSON.stringify(body),
      idempotencyKey,
    }),

  cancelLesson: (lessonId: string, body: { reason?: string; source?: 'learner' | 'school' }) =>
    apiRequest<Lesson>(`/operations/lessons/${lessonId}/cancel`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  rescheduleLesson: (lessonId: string, body: { start: string; end: string; vehicleId?: string; instructorId?: string; confirmLatePolicy?: boolean }) =>
    apiRequest<Lesson>(`/operations/lessons/${lessonId}/reschedule`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  completeLesson: (lessonId: string, body: { actualMinutes: number; driverId: string; attendance?: 'present' | 'absent'; notes?: string }) =>
    apiRequest<Lesson>(`/operations/lessons/${lessonId}/complete`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  submitFeedback: (lessonId: string, body: any) =>
    apiRequest<any>(`/operations/lessons/${lessonId}/feedback`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getUsage: (learnerId: string) => apiRequest<UsageSummary>(`/operations/usage?learnerId=${learnerId}`),
  getProgress: (learnerId: string) => apiRequest<ProgressResponse>(`/operations/progress/${learnerId}`),

  triggerDisruption: (body: {
    disruptionType: 'vehicle_breakdown' | 'instructor_sick'
    targetId: string
    start: string
    end: string
    reason: string
    idempotencyKey?: string
  }) =>
    apiRequest<DisruptionEvent>('/operations/disruptions/reassign', {
      method: 'POST',
      body: JSON.stringify(body),
      idempotencyKey: body.idempotencyKey,
    }),

  listDisruptions: () => apiRequest<DisruptionEvent[]>('/operations/disruptions'),

  driverLookup: (params: { timestamp: string; vehicleId?: string; regNo?: string }) => {
    const qs = new URLSearchParams()
    qs.set('timestamp', params.timestamp)
    if (params.vehicleId) qs.set('vehicleId', params.vehicleId)
    if (params.regNo) qs.set('regNo', params.regNo)
    return apiRequest<any>(`/operations/driver-lookup?${qs.toString()}`)
  },
}
