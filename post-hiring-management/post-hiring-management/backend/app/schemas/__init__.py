# Pydantic Schemas — re-export for clean imports

from .auth import CurrentUser
from .candidate import CandidateResponse
from .employee import (
    EmployeeCreate,
    EmployeeResponse,
    EmployeeStatus,
    EmployeeWithCandidateResponse,
    EmploymentType,
)
from .offer import (
    EmailDeliveryStatus,
    OfferCreate,
    OfferResponse,
    OfferStatus,
    OfferStatusUpdate,
)
from .document import (
    DocumentType,
    DocumentVerificationCreate,
    DocumentVerificationResponse,
    DocumentVerificationUpdate,
    VerificationStatus,
)
from .onboarding import (
    OnboardingProgressResponse,
    OnboardingTaskCreate,
    OnboardingTaskResponse,
    OnboardingTaskUpdate,
    TaskCategory,
    TaskStatus,
)
from .probation import (
    ProbationCreate,
    ProbationResponse,
    ProbationReviewUpdate,
    ProbationStatus,
)
from .attendance import (
    AttendancePolicyCreate,
    AttendancePolicyResponse,
    AttendanceResponse,
    AttendanceStatus,
    LeaveActionRequest,
    LeaveBalanceResponse,
    LeaveRequestCreate,
    LeaveRequestResponse,
    LeaveRequestStatus,
    LeaveType,
)
from .dashboard import (
    AttendanceTrendPoint,
    AttendanceTrendsResponse,
    DashboardKPIs,
    HiringFunnelResponse,
    HiringFunnelStage,
)

__all__ = [
    # auth
    "CurrentUser",
    # candidate
    "CandidateResponse",
    # employee
    "EmployeeCreate",
    "EmployeeResponse",
    "EmployeeStatus",
    "EmployeeWithCandidateResponse",
    "EmploymentType",
    # offer
    "EmailDeliveryStatus",
    "OfferCreate",
    "OfferResponse",
    "OfferStatus",
    "OfferStatusUpdate",
    # document
    "DocumentType",
    "DocumentVerificationCreate",
    "DocumentVerificationResponse",
    "DocumentVerificationUpdate",
    "VerificationStatus",
    # onboarding
    "OnboardingProgressResponse",
    "OnboardingTaskCreate",
    "OnboardingTaskResponse",
    "OnboardingTaskUpdate",
    "TaskCategory",
    "TaskStatus",
    # probation
    "ProbationCreate",
    "ProbationResponse",
    "ProbationReviewUpdate",
    "ProbationStatus",
    # attendance
    "AttendancePolicyCreate",
    "AttendancePolicyResponse",
    "AttendanceResponse",
    "AttendanceStatus",
    "LeaveActionRequest",
    "LeaveBalanceResponse",
    "LeaveRequestCreate",
    "LeaveRequestResponse",
    "LeaveRequestStatus",
    "LeaveType",
    # dashboard
    "AttendanceTrendPoint",
    "AttendanceTrendsResponse",
    "DashboardKPIs",
    "HiringFunnelResponse",
    "HiringFunnelStage",
]
