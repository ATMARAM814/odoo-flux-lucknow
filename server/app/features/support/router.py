from fastapi import APIRouter

from app.features.support.routers.admin_dashboard import router as admin_dashboard_router
from app.features.support.routers.alerts import router as alerts_router
from app.features.support.routers.breakdowns import router as breakdowns_router
from app.features.support.routers.documents import router as documents_router
from app.features.support.routers.fines import router as fines_router
from app.features.support.routers.fleet import router as fleet_router
from app.features.support.routers.fuel import router as fuel_router
from app.features.support.routers.licences import router as licences_router
from app.features.support.routers.maintenance import router as maintenance_router
from app.features.support.routers.mock_tests import router as mock_tests_router
from app.features.support.routers.readiness import router as readiness_router
from app.features.support.routers.rto_tests import router as rto_router

router = APIRouter(prefix="/support", tags=["support"])
router.include_router(fleet_router)
router.include_router(documents_router)
router.include_router(maintenance_router)
router.include_router(fuel_router)
router.include_router(breakdowns_router)
router.include_router(fines_router)
router.include_router(licences_router)
router.include_router(rto_router)
router.include_router(mock_tests_router)
router.include_router(readiness_router)
router.include_router(alerts_router)
router.include_router(admin_dashboard_router)


@router.get("/status")
def support_status():
    return {"module": "support", "owner": "support", "status": "active"}
