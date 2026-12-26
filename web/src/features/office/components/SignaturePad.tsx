import React, { useRef, useState } from "react";
import { Eraser, PenLine } from "lucide-react";

interface SignaturePadProps {
  onSave: (dataUrl: string) => Promise<void>;
  disabled?: boolean;
}

export function SignaturePad({ onSave, disabled }: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [hasStroke, setHasStroke] = useState(false);
  const [saving, setSaving] = useState(false);

  const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const scaleX = e.currentTarget.width / rect.width;
    const scaleY = e.currentTarget.height / rect.height;
    return { x: (e.clientX - rect.left) * scaleX, y: (e.clientY - rect.top) * scaleY };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const { x, y } = getPos(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#0f172a";
    setDrawing(true);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing) return;
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const { x, y } = getPos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
    setHasStroke(true);
  };

  const onPointerUp = () => setDrawing(false);

  const clear = () => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    setHasStroke(false);
  };

  const handleSave = async () => {
    if (!canvasRef.current || !hasStroke) return;
    setSaving(true);
    try {
      await onSave(canvasRef.current.toDataURL("image/png"));
      clear();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <canvas
        ref={canvasRef}
        width={640}
        height={200}
        className="fg-sig-canvas"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      />
      <div className="fg-toolbar" style={{ marginTop: 10, marginBottom: 0 }}>
        <button className="fg-btn fg-btn-sm" type="button" onClick={clear} disabled={saving || disabled}>
          <Eraser size={14} /> Clear
        </button>
        <button
          className="fg-btn fg-btn-primary fg-btn-sm"
          type="button"
          onClick={handleSave}
          disabled={!hasStroke || saving || disabled}
        >
          <PenLine size={14} /> {saving ? "Saving..." : "Save Enrollment Signature"}
        </button>
      </div>
    </div>
  );
}
