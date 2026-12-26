from typing import Any, Literal
from pydantic import BaseModel, ConfigDict, Field


BookingKind = Literal["trial", "road", "theory", "simulator", "extra", "refresher", "rto"]
LessonStatus = Literal["booked", "completed", "cancelled", "late_cancelled", "needs_rebooking"]
VehicleType = Literal["car", "scooter"]
Gender = Literal["male", "female", "other"]


class ShiftSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    instructorId: str
    dayOfWeek: int = Field(ge=0, le=6)
    shiftType: Literal["morning", "evening"]
    startTime: str
    endTime: str
    isActive: bool = True


class ShiftUpdateRequest(BaseModel):
    shifts: list[dict[str, Any]]


class LeaveCreateRequest(BaseModel):
    leaveType: Literal["sick", "planned"]
    start: str
    end: str
    reason: str | None = None
    autoReassign: bool = True


class LeaveResponse(BaseModel):
    id: str
    instructorId: str
    leaveType: str
    start: str
    end: str
    reason: str | None = None
    status: str


class InstructorCreateRequest(BaseModel):
    id: str | None = None
    name: str
    phone: str
    email: str | None = None
    gender: Gender = "male"
    qualifications: str = "LMV-TR"
    experienceYears: int = Field(default=1, ge=0)
    vehicleTypes: list[VehicleType] = Field(default_factory=lambda: ["car"])
    hourlyRatePaise: int = Field(default=20000, ge=0)
    status: Literal["active", "on_leave", "inactive"] = "active"
    bio: str | None = None
    shifts: list[Literal["morning", "evening"]] = Field(default_factory=lambda: ["morning", "evening"])


class InstructorUpdateRequest(BaseModel):
    name: str | None = None
    phone: str | None = None
    email: str | None = None
    gender: Gender | None = None
    qualifications: str | None = None
    experienceYears: int | None = Field(default=None, ge=0)
    vehicleTypes: list[VehicleType] | None = None
    hourlyRatePaise: int | None = Field(default=None, ge=0)
    status: Literal["active", "on_leave", "inactive"] | None = None
    bio: str | None = None


class InstructorSummary(BaseModel):
    id: str
    name: str
    phone: str
    email: str | None = None
    gender: str
    qualifications: str
    experienceYears: int
    vehicleTypes: list[str]
    hourlyRatePaise: int
    status: str
    bio: str | None = None
    assignedLessons: int = 0
    completedLessons: int = 0
    teachingHours: float = 0.0
    shifts: list[ShiftSchema] = Field(default_factory=list)
    activeLeaves: list[LeaveResponse] = Field(default_factory=list)


class SlotItem(BaseModel):
    start: str
    end: str
    vehicleId: str | None = None
    vehicleRegNo: str | None = None
    vehicleLabel: str | None = None
    instructorId: str
    instructorName: str
    instructorGender: str
    shiftType: str


class BookingCreateRequest(BaseModel):
    learnerId: str
    enrollmentId: str | None = None
    kind: BookingKind
    start: str
    end: str
    vehicleId: str | None = None
    instructorId: str | None = None
    vehicleType: VehicleType | None = None
    pickup: str | None = None
    pickupRequired: bool = False
    preferredGender: Gender | None = None
    notes: str | None = None
    confirmExtraCharge: bool = False


class RescheduleRequest(BaseModel):
    start: str
    end: str
    vehicleId: str | None = None
    instructorId: str | None = None
    reason: str | None = None
    confirmLatePolicy: bool = False


class CancelRequest(BaseModel):
    reason: str | None = None
    source: Literal["learner", "school"] = "learner"
    confirmLatePolicy: bool = False


class CompleteLessonRequest(BaseModel):
    actualMinutes: int = Field(gt=0, le=240)
    driverId: str
    attendance: Literal["present", "absent"] = "present"
    actualStart: str | None = None
    actualEnd: str | None = None
    notes: str | None = None


class SkillRatingInput(BaseModel):
    skillCode: str
    skillLabel: str | None = None
    rating: int = Field(ge=1, le=5)
    practised: bool = True
    notes: str | None = None


class FeedbackCreateRequest(BaseModel):
    topicsCovered: list[str] = Field(default_factory=list)
    skillRatings: list[SkillRatingInput] = Field(default_factory=list)
    strengths: str | None = None
    weaknesses: str | None = None
    mistakes: str | None = None
    feedbackText: str | None = None
    recommendedNextPractice: str | None = None


class DisruptionReassignRequest(BaseModel):
    disruptionType: Literal["vehicle_breakdown", "instructor_sick"]
    targetId: str
    start: str
    end: str
    reason: str | None = None
    idempotencyKey: str | None = None


class LessonResponse(BaseModel):
    id: str
    learnerId: str
    learnerName: str | None = None
    enrollmentId: str | None = None
    kind: str
    start: str
    end: str
    actualStart: str | None = None
    actualEnd: str | None = None
    status: str
    vehicleType: str
    vehicleId: str | None = None
    vehicleRegNo: str | None = None
    instructorId: str | None = None
    instructorName: str | None = None
    actualMinutes: int | None = None
    attendance: str
    driverId: str | None = None
    pickupRequired: bool
    pickup: str | None = None
    consumed: bool
    chargePaise: int
    billedSynced: bool
    cancelReason: str | None = None
    cancelledBy: str | None = None
    cancelledAt: str | None = None
    completedBy: str | None = None
    completedAt: str | None = None
    disruptedByEventId: str | None = None
    notes: str | None = None
    hasFeedback: bool = False


class UsageSummaryResponse(BaseModel):
    learnerId: str
    enrollmentId: str | None = None
    courseCode: str | None = None
    vehicleType: str | None = None
    totalIncluded: int
    completedIncluded: int
    lateCancelledIncluded: int
    consumed: int
    reservedFuture: int
    remaining: int
    extraCompleted: int
    extraBooked: int
    refresherCount: int
    theoryCount: int
    simulatorCount: int
    extraPricePaise: int
    refresherPricePaise: int
    unbilledChargePaise: int
