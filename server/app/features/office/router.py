from fastapi import APIRouter

router = APIRouter(prefix="/office", tags=["office (placeholder)"])


@router.get("/status")
def office_status():
    return {
        "module": "office",
        "owner": "Atharv",
        "status": "placeholder",
        "message": "Office module router reserved for Atharv (feat/office-v2).",
    }
