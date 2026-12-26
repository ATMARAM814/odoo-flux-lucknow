"""Razorpay Standard Checkout (TEST MODE) integration for FirstGear Office Billing."""
from __future__ import annotations

import os
from datetime import datetime, timezone
from typing import Any, Optional

import razorpay
from fastapi import APIRouter, Depends, Header, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .auth import UserContext, get_current_user
from .db import get_db
from .errors import OfficeError
from .models import Invoice, Learner, Payment, RazorpayOrder
from .schemas import PaymentOut
from .services import generate_receipt_number, invoice_to_out, new_id, recalculate_invoice

razorpay_router = APIRouter(prefix="/payments/razorpay", tags=["office:razorpay"])


class RazorpayCreateOrderRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    invoice_id: str = Field(..., alias="invoiceId")
    amount_paise: int = Field(..., alias="amountPaise")


class RazorpayVerifyRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    razorpay_order_id: str = Field(..., alias="razorpayOrderId")
    razorpay_payment_id: str = Field(..., alias="razorpayPaymentId")
    razorpay_signature: str = Field(..., alias="razorpaySignature")


def _get_razorpay_config() -> tuple[str, str, str]:
    if not os.getenv("RAZORPAY_KEY_ID") or not os.getenv("RAZORPAY_KEY_SECRET"):
        try:
            from dotenv import load_dotenv
            load_dotenv(override=False)
        except Exception:
            pass
    mode = (os.getenv("RAZORPAY_MODE") or "test").strip().lower()
    key_id = (os.getenv("RAZORPAY_KEY_ID") or "").strip()
    key_secret = (os.getenv("RAZORPAY_KEY_SECRET") or "").strip()
    if not key_id or not key_secret:
        raise OfficeError(
            500,
            "RAZORPAY_NOT_CONFIGURED",
            "Razorpay test credentials are not configured on the backend.",
        )
    if mode == "test" and not key_id.startswith("rzp_test_"):
        raise OfficeError(
            500,
            "RAZORPAY_MODE_MISMATCH",
            "RAZORPAY_MODE is set to 'test', but RAZORPAY_KEY_ID is not a test-mode key (must start with rzp_test_).",
        )
    return key_id, key_secret, mode


def _get_razorpay_client() -> tuple[razorpay.Client, str, str]:
    key_id, key_secret, mode = _get_razorpay_config()
    return razorpay.Client(auth=(key_id, key_secret)), key_id, mode


def _finalize_captured_payment(
    db: Session,
    *,
    order: RazorpayOrder,
    razorpay_payment_id: str,
    actor_user_id: str,
    provider_status: str = "captured",
) -> dict[str, Any]:
    """Idempotently record a verified, captured Razorpay payment against the original invoice."""
    if order.status == "captured" and order.payment_id:
        existing = db.get(Payment, order.payment_id)
        inv = db.get(Invoice, order.invoice_id)
        if existing and inv:
            return {
                "status": "captured",
                "duplicate": True,
                "payment": PaymentOut.model_validate(existing).model_dump(mode="json", by_alias=True),
                "invoice": invoice_to_out(db, inv).model_dump(mode="json", by_alias=True),
            }

    # Global dedupe by razorpay_payment_id in Payment.reference
    existing_ref = db.execute(
        select(Payment).where(Payment.reference == razorpay_payment_id)
    ).scalar_one_or_none()
    if existing_ref:
        order.razorpay_payment_id = razorpay_payment_id
        order.payment_id = existing_ref.id
        order.status = "captured"
        db.commit()
        inv = db.get(Invoice, order.invoice_id)
        return {
            "status": "captured",
            "duplicate": True,
            "payment": PaymentOut.model_validate(existing_ref).model_dump(mode="json", by_alias=True),
            "invoice": invoice_to_out(db, inv).model_dump(mode="json", by_alias=True) if inv else None,
        }

    inv = db.get(Invoice, order.invoice_id)
    if not inv:
        raise OfficeError(404, "INVOICE_NOT_FOUND", f"Invoice '{order.invoice_id}' not found.")

    if order.amount_paise > inv.due_paise:
        # Provider captured more than currently due — preserve for manual reconciliation, do not silently lose
        order.razorpay_payment_id = razorpay_payment_id
        order.status = "reconciled"
        order.notes = f"Needs reconciliation: captured {order.amount_paise} paise, invoice due {inv.due_paise} paise."
        db.commit()
        return {
            "status": "reconciliation_required",
            "message": "Payment was captured by Razorpay and flagged for office reconciliation.",
            "orderId": order.razorpay_order_id,
            "paymentId": razorpay_payment_id,
        }

    received_at = datetime.now(timezone.utc)
    payment = Payment(
        id=new_id("PAY"),
        invoice_id=inv.id,
        learner_id=inv.learner_id,
        receipt_number=generate_receipt_number(db, received_at),
        amount_paise=order.amount_paise,
        method="razorpay",
        reference=razorpay_payment_id,
        received_at=received_at,
        recorded_by=actor_user_id,
        idempotency_key=f"rzp:{razorpay_payment_id}",
        notes=f"Razorpay Test Mode · Order {order.razorpay_order_id} · Status: {provider_status}",
    )
    db.add(payment)
    recalculate_invoice(db, inv)
    order.razorpay_payment_id = razorpay_payment_id
    order.payment_id = payment.id
    order.status = "captured"
    db.commit()
    db.refresh(payment)
    db.refresh(inv)

    return {
        "status": "captured",
        "duplicate": False,
        "mode": order.mode,
        "payment": PaymentOut.model_validate(payment).model_dump(mode="json", by_alias=True),
        "invoice": invoice_to_out(db, inv).model_dump(mode="json", by_alias=True),
    }


@razorpay_router.post("/create-order")
def create_razorpay_order(
    payload: RazorpayCreateOrderRequest,
    idempotency_key: Optional[str] = Header(default=None, alias="Idempotency-Key"),
    db: Session = Depends(get_db),
    user: UserContext = Depends(get_current_user),
):
    inv = db.get(Invoice, payload.invoice_id)
    if not inv:
        raise OfficeError(404, "INVOICE_NOT_FOUND", f"Invoice '{payload.invoice_id}' not found.")

    if user.role == "learner":
        if user.learner_id != inv.learner_id:
            raise OfficeError(403, "FORBIDDEN", "You can only pay your own invoices.")
    elif not user.is_office_staff:
        raise OfficeError(403, "FORBIDDEN", "Not authorized to create payment orders for this invoice.")

    if inv.status == "void":
        raise OfficeError(409, "INVOICE_VOID", "Cannot pay a void invoice.")
    if inv.due_paise <= 0 or inv.status == "paid":
        raise OfficeError(409, "INVOICE_ALREADY_PAID", "This invoice is already fully paid.")
    if payload.amount_paise < 100:
        raise OfficeError(422, "AMOUNT_TOO_SMALL", "Minimum Razorpay payment amount is ₹1.00 (100 paise).")
    if payload.amount_paise > inv.due_paise:
        raise OfficeError(
            409,
            "OVERPAYMENT_NOT_ALLOWED",
            f"Requested amount exceeds pending due of ₹{inv.due_paise / 100:.2f}.",
        )

    client, key_id, mode = _get_razorpay_client()
    learner = db.get(Learner, inv.learner_id)

    # Idempotent repeat check
    if idempotency_key:
        existing_order = db.execute(
            select(RazorpayOrder).where(RazorpayOrder.idempotency_key == idempotency_key)
        ).scalar_one_or_none()
        if existing_order:
            return {
                "keyId": key_id,
                "orderId": existing_order.razorpay_order_id,
                "amountPaise": existing_order.amount_paise,
                "currency": existing_order.currency,
                "mode": existing_order.mode,
                "invoiceId": inv.id,
                "invoiceNumber": inv.invoice_number,
                "learnerName": learner.name if learner else inv.learner_id,
                "learnerEmail": learner.email if learner else None,
                "learnerPhone": learner.phone if learner else None,
                "businessName": "FirstGear Driving School",
            }

    local_id = new_id("RZO")
    try:
        rzp_order = client.order.create(
            {
                "amount": payload.amount_paise,
                "currency": "INR",
                "receipt": local_id,
                "payment_capture": 1,
                "notes": {
                    "invoice_id": inv.id,
                    "invoice_number": inv.invoice_number,
                    "learner_id": inv.learner_id,
                    "mode": mode,
                },
            }
        )
    except Exception as exc:
        raise OfficeError(502, "RAZORPAY_ORDER_FAILED", f"Could not create Razorpay order: {exc}") from exc

    order_row = RazorpayOrder(
        id=local_id,
        razorpay_order_id=rzp_order["id"],
        invoice_id=inv.id,
        learner_id=inv.learner_id,
        amount_paise=payload.amount_paise,
        currency="INR",
        status="created",
        mode=mode,
        idempotency_key=idempotency_key,
    )
    db.add(order_row)
    db.commit()

    return {
        "keyId": key_id,
        "orderId": order_row.razorpay_order_id,
        "amountPaise": order_row.amount_paise,
        "currency": "INR",
        "mode": mode,
        "invoiceId": inv.id,
        "invoiceNumber": inv.invoice_number,
        "learnerName": learner.name if learner else inv.learner_id,
        "learnerEmail": learner.email if learner else None,
        "learnerPhone": learner.phone if learner else None,
        "businessName": "FirstGear Driving School",
    }


@razorpay_router.post("/verify")
def verify_razorpay_payment(
    payload: RazorpayVerifyRequest,
    db: Session = Depends(get_db),
    user: UserContext = Depends(get_current_user),
):
    order = db.execute(
        select(RazorpayOrder).where(RazorpayOrder.razorpay_order_id == payload.razorpay_order_id)
    ).scalar_one_or_none()
    if not order:
        raise OfficeError(404, "ORDER_NOT_FOUND", "Razorpay order record not found.")

    if user.role == "learner":
        if user.learner_id != order.learner_id:
            raise OfficeError(403, "FORBIDDEN", "You can only verify payments for your own invoices.")
    elif not user.is_office_staff:
        raise OfficeError(403, "FORBIDDEN", "Not authorized to verify this payment.")

    # Already finalized? Return existing receipt idempotently without calling provider again
    if order.status == "captured" and order.payment_id:
        return _finalize_captured_payment(
            db,
            order=order,
            razorpay_payment_id=payload.razorpay_payment_id,
            actor_user_id=user.user_id,
        )

    client, _key_id, _mode = _get_razorpay_client()
    try:
        client.utility.verify_payment_signature(
            {
                "razorpay_order_id": order.razorpay_order_id,
                "razorpay_payment_id": payload.razorpay_payment_id,
                "razorpay_signature": payload.razorpay_signature,
            }
        )
    except Exception:
        order.status = "failed"
        order.notes = "Signature verification failed."
        db.commit()
        raise OfficeError(400, "INVALID_PAYMENT_SIGNATURE", "Payment signature verification failed.")

    # Authoritatively fetch payment status from Razorpay API
    try:
        rzp_payment = client.payment.fetch(payload.razorpay_payment_id)
    except Exception as exc:
        raise OfficeError(502, "RAZORPAY_FETCH_FAILED", f"Unable to confirm payment status with Razorpay: {exc}") from exc

    if rzp_payment.get("order_id") != order.razorpay_order_id:
        raise OfficeError(400, "ORDER_ID_MISMATCH", "Payment does not belong to the expected order.")
    if int(rzp_payment.get("amount", 0)) != order.amount_paise or rzp_payment.get("currency") != "INR":
        raise OfficeError(400, "AMOUNT_MISMATCH", "Payment amount or currency does not match the order.")

    provider_status = str(rzp_payment.get("status") or "").lower()
    if provider_status == "authorized":
        order.razorpay_payment_id = payload.razorpay_payment_id
        order.status = "authorized"
        db.commit()
        return {
            "status": "pending_capture",
            "message": "Payment is authorized and awaiting capture confirmation from Razorpay.",
            "orderId": order.razorpay_order_id,
            "paymentId": payload.razorpay_payment_id,
        }
    if provider_status != "captured":
        order.razorpay_payment_id = payload.razorpay_payment_id
        order.status = "failed"
        order.notes = f"Provider status: {provider_status}"
        db.commit()
        raise OfficeError(400, "PAYMENT_NOT_CAPTURED", f"Payment status is '{provider_status}' and cannot be recorded as collected.")

    return _finalize_captured_payment(
        db,
        order=order,
        razorpay_payment_id=payload.razorpay_payment_id,
        actor_user_id=user.user_id,
        provider_status=provider_status,
    )


@razorpay_router.post("/webhook")
async def razorpay_webhook(
    request: Request,
    x_razorpay_signature: Optional[str] = Header(default=None, alias="X-Razorpay-Signature"),
    db: Session = Depends(get_db),
):
    webhook_secret = (os.getenv("RAZORPAY_WEBHOOK_SECRET") or "").strip()
    raw_body = await request.body()
    if webhook_secret:
        if not x_razorpay_signature:
            raise OfficeError(400, "MISSING_WEBHOOK_SIGNATURE", "Missing X-Razorpay-Signature header.")
        client, _key_id, _mode = _get_razorpay_client()
        try:
            client.utility.verify_webhook_signature(
                raw_body.decode("utf-8"),
                x_razorpay_signature,
                webhook_secret,
            )
        except Exception:
            raise OfficeError(400, "INVALID_WEBHOOK_SIGNATURE", "Webhook signature verification failed.")

    data = await request.json()
    event = str(data.get("event") or "")
    payment_entity = (data.get("payload") or {}).get("payment", {}).get("entity") or {}
    rzp_order_id = payment_entity.get("order_id")
    rzp_payment_id = payment_entity.get("id")
    if not rzp_order_id or not rzp_payment_id:
        return {"ok": True, "ignored": True}

    order = db.execute(
        select(RazorpayOrder).where(RazorpayOrder.razorpay_order_id == rzp_order_id)
    ).scalar_one_or_none()
    if not order:
        return {"ok": True, "ignored": True, "reason": "order_not_found"}

    if event == "payment.captured":
        if int(payment_entity.get("amount", 0)) != order.amount_paise:
            return {"ok": False, "error": "amount_mismatch"}
        result = _finalize_captured_payment(
            db,
            order=order,
            razorpay_payment_id=rzp_payment_id,
            actor_user_id="RAZORPAY_WEBHOOK",
            provider_status="captured",
        )
        return {"ok": True, "result": result.get("status")}
    if event == "payment.failed":
        if order.status != "captured":
            order.razorpay_payment_id = rzp_payment_id
            order.status = "failed"
            db.commit()
        return {"ok": True, "result": "failed"}

    return {"ok": True, "ignored": True, "event": event}
