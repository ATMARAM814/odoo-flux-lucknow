export type Role = "admin" | "staff" | "instructor" | "learner" | "parent" | "mechanic";

export interface DemoUser {
  userId: string;
  role: Role;
  learnerId?: string | null;
  instructorId?: string | null;
  displayName: string;
}

export interface OfficeSettings {
  id: string;
  gstRateBps: number;
  gstInclusive: boolean;
  extraLessonPricePaise: number;
  schoolName: string;
  schoolAddress: string;
  schoolGstin: string;
  updatedAt: string;
}

export interface EnquiryEvent {
  id: string;
  eventType: string;
  fromStage?: string | null;
  toStage?: string | null;
  note?: string | null;
  actorUserId?: string | null;
  createdAt: string;
}

export interface Enquiry {
  id: string;
  learnerId?: string | null;
  source: "call" | "walk_in" | "whatsapp";
  stage: "new" | "contacted" | "trial_requested" | "trial_completed" | "converted" | "closed";
  studentName: string;
  age?: number | null;
  phone: string;
  email?: string | null;
  address?: string | null;
  preferredVehicleType: "car" | "scooter";
  hasLl: boolean;
  llStatus?: string | null;
  preferredLessonTime?: string | null;
  pickupLocation?: string | null;
  instructorPreference?: string | null;
  trialRequired: boolean;
  trialBookingId?: string | null;
  trialNotes?: string | null;
  followUpDate?: string | null;
  enquiryDate: string;
  notes?: string | null;
  convertedEnrollmentId?: string | null;
  duplicatePhoneWarning: boolean;
  matchingLearnerIds: string[];
  events: EnquiryEvent[];
  createdAt: string;
  updatedAt: string;
}

export interface Learner {
  id: string;
  name: string;
  age?: number | null;
  phone: string;
  email?: string | null;
  address?: string | null;
  pickup?: string | null;
  pickupLocation?: string | null;
  preferredTime?: string | null;
  preferredVehicleType?: string | null;
  preference?: string | null;
  instructorPreference?: string | null;
  documentStatus: string;
  hasLl: boolean;
  llNumber?: string | null;
  hasDl: boolean;
  dlNumber?: string | null;
  guardianName?: string | null;
  guardianPhone?: string | null;
  notes?: string | null;
  linkedParentUserIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ParentLink {
  id: string;
  parentUserId: string;
  learnerId: string;
  parentName: string;
  parentPhone?: string | null;
  relationshipLabel: string;
  verified: boolean;
  createdAt: string;
}

export interface Course {
  id: string;
  code: string;
  name: string;
  description: string;
  vehicleType: "car" | "scooter";
  pricePaise: number;
  includedLessons: number;
  durationMin: number;
  simulatorCount: number;
  includesHomePickup: boolean;
  includesTheory: boolean;
  includesLicenceAssistance: boolean;
  includesRtoBooking: boolean;
  includesTestCar: boolean;
  requiresExistingLicence: boolean;
  isPayPerLesson: boolean;
  extraPricePaise: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Enrollment {
  id: string;
  learnerId: string;
  courseId: string;
  courseCode: string;
  courseName: string;
  sourceEnquiryId?: string | null;
  vehicleType: string;
  pricePaise: number;
  includedLessons: number;
  durationMin: number;
  simulatorCount: number;
  extraPricePaise: number;
  includesHomePickup: boolean;
  includesTheory: boolean;
  includesLicenceAssistance: boolean;
  includesRtoBooking: boolean;
  includesTestCar: boolean;
  paymentPlan: "full" | "half_split" | "installments";
  status: string;
  enrolledOn: string;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentRecord {
  id: string;
  learnerId: string;
  docType: string;
  title: string;
  status: "missing" | "received" | "verified" | "rejected";
  fileName?: string | null;
  mimeType?: string | null;
  sizeBytes?: number | null;
  hasFile: boolean;
  signatureDataUrl?: string | null;
  signedAt?: string | null;
  verifiedBy?: string | null;
  verifiedAt?: string | null;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceItem {
  id: string;
  invoiceId: string;
  category: string;
  description: string;
  quantity: number;
  unitPricePaise: number;
  amountPaise: number;
  isGovtFee: boolean;
  isTaxable: boolean;
  sourceLessonId?: string | null;
  courseCodeRef?: string | null;
  createdAt: string;
}

export interface Payment {
  id: string;
  invoiceId: string;
  learnerId: string;
  receiptNumber: string;
  amountPaise: number;
  method: "cash" | "upi" | "card" | "razorpay";
  reference?: string | null;
  receivedAt: string;
  recordedBy: string;
  notes?: string | null;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  learnerId: string;
  learnerName?: string | null;
  enrollmentId?: string | null;
  issueDate: string;
  dueDate?: string | null;
  subtotalPaise: number;
  discountPaise: number;
  gstRateBps: number;
  gstInclusive: boolean;
  gstPaise: number;
  govtFeePaise: number;
  totalPaise: number;
  paidPaise: number;
  duePaise: number;
  status: "unpaid" | "partial" | "paid" | "void";
  notes?: string | null;
  items: InvoiceItem[];
  payments: Payment[];
  createdAt: string;
  updatedAt: string;
}

export interface LearnerOverview {
  learner: Learner;
  parentLinks: ParentLink[];
  enrollments: Enrollment[];
  documents: DocumentRecord[];
  invoices: Invoice[];
  enquiries: Enquiry[];
  lessons: any[];
  learningSummary: any | null;
  peerSource: string;
  peerErrors: Record<string, string>;
}

export interface ChargeSyncResult {
  scannedLessons: number;
  importedCount: number;
  skippedDuplicates: number;
  skippedNonBillable: number;
  importedItems: any[];
  peerError?: string | null;
}

export interface InstructorPayrollRow {
  instructorId: string;
  instructorName: string;
  hourlyRatePaise: number;
  completedLessonCount: number;
  excludedLessonCount: number;
  totalActualMinutes: number;
  totalHours: number;
  earningsPaise: number;
  lessons: any[];
}

export interface PayrollReport {
  fromDate: string;
  toDate: string;
  totalMinutes: number;
  totalHours: number;
  totalEarningsPaise: number;
  instructors: InstructorPayrollRow[];
  peerSource: string;
  peerError?: string | null;
}

export interface OwnerReport {
  period: string;
  fromDate: string;
  toDate: string;
  totalEnquiries: number;
  convertedEnquiries: number;
  conversionRatePercent: number | null;
  activeLearners: number;
  newEnrollments: number;
  totalBilledPaise: number;
  schoolIncomeBilledPaise: number;
  totalCollectedPaise: number;
  govtFeePassThroughPaise: number;
  outstandingBalancePaise: number;
  gstBilledPaise: number;
  incomeByCourse: { courseCode: string; amountPaise: number }[];
  incomeByCategory: { category: string; amountPaise: number }[];
  unpaidLearners: { learnerId: string; learnerName: string; phone: string; duePaise: number; invoiceCount: number }[];
  instructorPayrollPaise: number;
  fleetRunningCostsPaise: number;
  fleetBreakdownCount: number;
  fleetCostsByVehicle: {
    vehicleId: string;
    fuelPaise: number;
    servicePaise: number;
    otherPaise: number;
    totalPaise: number;
    breakdownCount: number;
  }[];
  firstAttemptTotal: number;
  firstAttemptPassed: number;
  firstAttemptPassRatePercent: number | null;
  peerErrors: Record<string, string>;
  peerSource: string;
}
