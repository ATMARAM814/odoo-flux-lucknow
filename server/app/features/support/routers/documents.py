import uuid
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, Query, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.errors import AppError
from app.core.schemas import CamelModel
from app.core.security import CurrentUser, require_roles
from app.features.support.models import Vehicle, VehicleDocument
from app.features.support.services.alerts_helper import IST, upsert_notification

router = APIRouter(tags=["support:documents"])

DocType = Literal["rc", "insurance", "puc", "permit", "fitness"]
VerificationStatus = Literal["pending", "verified", "rejected"]


def _expiry_state(expiry: date | None) -> tuple[str, int | None]:
    if expiry is None:
        return "unknown", None
    days_left = (expiry - date.today()).days
    if days_left < 0:
        return "expired", days_left
    if days_left <= 30:
        return "expiring_soon", days_left
    return "valid", days_left


class DocumentOut(CamelModel):
    id: str
    vehicle_id: str
    doc_type: str
    title: str
    document_number: str | None = None
    issue_date: date | None = None
    expiry_date: date | None = None
    expiry_state: str = "unknown"
    days_until_expiry: int | None = None
    verification_status: str
    file_name: str | None = None
    mime_type: str | None = None
    is_synthetic: bool
    notes: str | None = None
    created_at: datetime | None = None


class DocumentCreate(CamelModel):
    vehicle_id: str
    doc_type: DocType
    title: str
    document_number: str | None = None
    issue_date: date | None = None
    expiry_date: date | None = None
    verification_status: VerificationStatus = "pending"
    notes: str | None = None
    is_synthetic: bool = True


class DocumentUpdate(CamelModel):
    title: str | None = None
    document_number: str | None = None
    issue_date: date | None = None
    expiry_date: date | None = None
    verification_status: VerificationStatus | None = None
    notes: str | None = None


def _to_out(doc: VehicleDocument) -> DocumentOut:
    state, days_left = _expiry_state(doc.expiry_date)
    return DocumentOut(
        id=doc.id,
        vehicle_id=doc.vehicle_id,
        doc_type=doc.doc_type,
        title=doc.title,
        document_number=doc.document_number,
        issue_date=doc.issue_date,
        expiry_date=doc.expiry_date,
        expiry_state=state,
        days_until_expiry=days_left,
        verification_status=doc.verification_status,
        file_name=doc.file_name,
        mime_type=doc.mime_type,
        is_synthetic=doc.is_synthetic,
        notes=doc.notes,
        created_at=doc.created_at,
    )


def _sync_doc_alert(db: Session, doc: VehicleDocument) -> None:
    state, days_left = _expiry_state(doc.expiry_date)
    if state in ("expired", "expiring_soon"):
        label = "EXPIRED" if state == "expired" else f"expires in {days_left} days"
        upsert_notification(
            db,
            dedupe_key=f"vehicle-doc-expiry:{doc.id}",
            notification_type="insurance_expiry" if doc.doc_type == "insurance" else "document_expiry",
            title=f"{doc.vehicle_id} {doc.doc_type.upper()} {label}",
            message=f"{doc.title} for vehicle {doc.vehicle_id} ({doc.document_number or 'N/A'}) {label} ({doc.expiry_date}).",
            recipient_role="staff",
            source_id=doc.id,
            due_at=datetime.now(IST),
        )


@router.get("/documents", response_model=list[DocumentOut])
def list_documents(
    vehicle_id: str | None = Query(default=None, alias="vehicleId"),
    doc_type: str | None = Query(default=None, alias="docType"),
    expiry_state: str | None = Query(default=None, alias="expiryState"),
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin", "staff", "mechanic")),
):
    q = db.query(VehicleDocument)
    if vehicle_id:
        q = q.filter(VehicleDocument.vehicle_id == vehicle_id)
    if doc_type:
        q = q.filter(VehicleDocument.doc_type == doc_type)
    items = [_to_out(d) for d in q.order_by(VehicleDocument.expiry_date.asc().nulls_last(), VehicleDocument.vehicle_id).all()]
    if expiry_state:
        items = [d for d in items if d.expiry_state == expiry_state]
    return items


@router.post("/documents", response_model=DocumentOut, status_code=201)
def create_document(
    payload: DocumentCreate,
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin", "staff")),
):
    if not db.query(Vehicle).filter(Vehicle.id == payload.vehicle_id).first():
        raise AppError(404, "VEHICLE_NOT_FOUND", f"Vehicle '{payload.vehicle_id}' not found")

    doc = VehicleDocument(
        id=f"DOC-{uuid.uuid4().hex[:8].upper()}",
        vehicle_id=payload.vehicle_id,
        doc_type=payload.doc_type,
        title=payload.title.strip(),
        document_number=payload.document_number,
        issue_date=payload.issue_date,
        expiry_date=payload.expiry_date,
        verification_status=payload.verification_status,
        is_synthetic=payload.is_synthetic,
        notes=payload.notes,
    )
    db.add(doc)
    db.flush()
    _sync_doc_alert(db, doc)
    db.commit()
    db.refresh(doc)
    return _to_out(doc)


@router.post("/documents/upload", response_model=DocumentOut, status_code=201)
async def upload_document(
    vehicle_id: str = Form(..., alias="vehicleId"),
    doc_type: DocType = Form(..., alias="docType"),
    title: str = Form(...),
    document_number: str | None = Form(default=None, alias="documentNumber"),
    expiry_date: date | None = Form(default=None, alias="expiryDate"),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin", "staff")),
):
    if not db.query(Vehicle).filter(Vehicle.id == vehicle_id).first():
        raise AppError(404, "VEHICLE_NOT_FOUND", f"Vehicle '{vehicle_id}' not found")

    upload_dir = Path(settings.upload_dir) / "vehicle_docs"
    upload_dir.mkdir(parents=True, exist_ok=True)
    doc_id = f"DOC-{uuid.uuid4().hex[:8].upper()}"
    safe_name = Path(file.filename or "document.bin").name
    dest = upload_dir / f"{doc_id}_{safe_name}"
    content = await file.read()
    dest.write_bytes(content)

    doc = VehicleDocument(
        id=doc_id,
        vehicle_id=vehicle_id,
        doc_type=doc_type,
        title=title.strip(),
        document_number=document_number,
        expiry_date=expiry_date,
        verification_status="pending",
        file_name=safe_name,
        file_path=str(dest),
        mime_type=file.content_type or "application/octet-stream",
        is_synthetic=True,
    )
    db.add(doc)
    db.flush()
    _sync_doc_alert(db, doc)
    db.commit()
    db.refresh(doc)
    return _to_out(doc)


@router.get("/documents/{doc_id}/file")
def download_document_file(
    doc_id: str,
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin", "staff", "mechanic")),
):
    doc = db.query(VehicleDocument).filter(VehicleDocument.id == doc_id).first()
    if not doc or not doc.file_path or not Path(doc.file_path).exists():
        raise AppError(404, "FILE_NOT_FOUND", "Document file not available")
    return FileResponse(doc.file_path, filename=doc.file_name or doc.id, media_type=doc.mime_type or "application/octet-stream")


@router.patch("/documents/{doc_id}", response_model=DocumentOut)
def update_document(
    doc_id: str,
    payload: DocumentUpdate,
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin", "staff")),
):
    doc = db.query(VehicleDocument).filter(VehicleDocument.id == doc_id).first()
    if not doc:
        raise AppError(404, "DOCUMENT_NOT_FOUND", f"Document '{doc_id}' not found")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(doc, k, v)
    db.flush()
    _sync_doc_alert(db, doc)
    db.commit()
    db.refresh(doc)
    return _to_out(doc)


@router.delete("/documents/{doc_id}", status_code=204)
def delete_document(
    doc_id: str,
    db: Session = Depends(get_db),
    _user: CurrentUser = Depends(require_roles("admin")),
):
    doc = db.query(VehicleDocument).filter(VehicleDocument.id == doc_id).first()
    if not doc:
        raise AppError(404, "DOCUMENT_NOT_FOUND", f"Document '{doc_id}' not found")
    db.delete(doc)
    db.commit()
    return None
