export interface Shift {
  id: string
  instructorId: string
  dayOfWeek: number
  shiftType: 'morning' | 'evening'
  startTime: string
  endTime: string
  isActive: boolean
}

export interface LeaveRecord {
  id: string
  instructorId: string
  leaveType: 'sick' | 'planned'
  start: string
  end: string
  reason?: string | null
  status: string
}

export interface Instructor {
  id: string
  name: string
  phone: string
  email?: string | null
  gender: 'male' | 'female' | 'other'
  qualifications: string
  experienceYears: number
  vehicleTypes: ('car' | 'scooter')[]
  hourlyRatePaise: number
  status: 'active' | 'on_leave' | 'inactive'
  bio?: string | null
  assignedLessons: number
  completedLessons: number
  teachingHours: number
  shifts: Shift[]
  activeLeaves: LeaveRecord[]
}

export interface Learner {
  id: string
  name: string
  phone: string
  pickup?: string
  pickupRequired?: boolean
  documentStatus?: string
  hasLL?: boolean
  linkedParentUserIds?: string[]
  preference?: { preferredGender?: string | null; preferredTime?: string | null }
}

export interface Vehicle {
  id: string
  regNo: string
  label: string
  vehicleType: 'car' | 'scooter'
  dualControl: boolean
  status: string
}

export interface SlotItem {
  start: string
  end: string
  vehicleId: string | null
  vehicleRegNo: string | null
  vehicleLabel: string | null
  instructorId: string
  instructorName: string
  instructorGender: string
  shiftType: string
}

export interface Lesson {
  id: string
  learnerId: string
  learnerName: string | null
  enrollmentId: string | null
  kind: 'trial' | 'road' | 'theory' | 'simulator' | 'extra' | 'refresher' | 'rto'
  start: string
  end: string
  actualStart?: string | null
  actualEnd?: string | null
  status: 'booked' | 'completed' | 'cancelled' | 'late_cancelled' | 'needs_rebooking'
  vehicleType: 'car' | 'scooter'
  vehicleId: string | null
  vehicleRegNo: string | null
  instructorId: string | null
  instructorName: string | null
  actualMinutes: number | null
  attendance: string
  driverId: string | null
  pickupRequired: boolean
  pickup: string | null
  consumed: boolean
  chargePaise: number
  billedSynced: boolean
  cancelReason?: string | null
  disruptedByEventId?: string | null
  notes?: string | null
  hasFeedback: boolean
  feedback?: {
    feedbackText?: string | null
    weaknesses?: string | null
    recommendedNextPractice?: string | null
    topicsCovered?: string[]
    skillRatings?: { skillCode: string; skillLabel?: string; rating: number; practised?: boolean }[]
  } | null
}

export interface UsageSummary {
  learnerId: string
  enrollmentId: string | null
  courseCode: string | null
  vehicleType: string | null
  totalIncluded: number
  completedIncluded: number
  lateCancelledIncluded: number
  consumed: number
  reservedFuture: number
  remaining: number
  available?: number
  extraCompleted: number
  extraBooked: number
  refresherCount: number
  theoryCount: number
  theoryCompleted?: number
  theoryReserved?: number
  simulatorCount: number
  simulatorTotal?: number
  simulatorCompleted?: number
  simulatorReserved?: number
  simulatorRemaining?: number
  simulatorAvailable?: number
  extraPricePaise: number
  refresherPricePaise: number
  unbilledChargePaise: number
}

export interface SkillItem {
  skillCode: string
  skillLabel: string
  rating: number
  lessonId?: string | null
}

export interface FeedbackEntry {
  id: string
  lessonId: string
  date: string
  instructorId: string
  instructorName: string
  topicsCovered: string[]
  strengths?: string | null
  weaknesses?: string | null
  mistakes?: string | null
  feedbackText?: string | null
  recommendedNextPractice?: string | null
  skillRatings: { skillCode: string; skillLabel: string; rating: number; practised: boolean }[]
}

export interface ProgressResponse {
  learner: Learner
  vehicleType: 'car' | 'scooter'
  usage: UsageSummary
  attendanceRate: number
  averageRating: number
  readiness: {
    ready: boolean
    label: string
    disclaimer: string
    threshold: number
  }
  skills: SkillItem[]
  weakAreas: SkillItem[]
  strongAreas: SkillItem[]
  trend: Record<string, any>[]
  feedbackHistory: FeedbackEntry[]
  handoverSummary: {
    lastInstructor: string | null
    recommendedNextPractice: string | null
    weakAreaLabels: string[]
    lastFeedbackText: string | null
  }
  lessons: Lesson[]
}

export interface DisruptionEvent {
  eventId: string
  idempotentReplay?: boolean
  disruptionType: string
  targetId: string
  start?: string
  end?: string
  reason?: string
  affectedCount: number
  reassigned: any[]
  needsRebooking: any[]
  rtoConflicts: any[]
  creditDeducted: boolean
}
