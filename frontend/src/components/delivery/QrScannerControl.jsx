import { useEffect, useRef, useState } from "react";
import Button from "../ui/Button.jsx";
import { Input } from "../ui/Input.jsx";

export default function QrScannerControl({
  purposeLabel = "Pickup",
  submitLabel = "Confirm with QR",
  isBusy = false,
  onSubmitQr,
}) {
  const [qrPayload, setQrPayload] = useState("");
  const [notes, setNotes] = useState("");
  const [scanMessage, setScanMessage] = useState("");
  const [scanError, setScanError] = useState("");
  const [cameraActive, setCameraActive] = useState(false);

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const timerRef = useRef(null);

  const stopCamera = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => () => stopCamera(), []);

  const handleStartCameraScan = async () => {
    setScanError("");
    setScanMessage("");

    if (
      typeof window === "undefined" ||
      !navigator?.mediaDevices?.getUserMedia ||
      typeof window.BarcodeDetector === "undefined"
    ) {
      setScanError(
        "Live camera BarcodeDetector is unavailable in this browser. Upload the QR image file or paste the scanned QR payload below."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      setCameraActive(true);

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
      timerRef.current = setInterval(async () => {
        if (!videoRef.current || videoRef.current.readyState < 2) return;
        try {
          const codes = await detector.detect(videoRef.current);
          if (codes.length > 0 && codes[0].rawValue) {
            const detected = codes[0].rawValue;
            setQrPayload(detected);
            setScanMessage("QR code scanned from camera. Click Confirm to verify on server.");
            stopCamera();
          }
        } catch {
          // Frame decode error ignored while scanning
        }
      }, 450);
    } catch (err) {
      stopCamera();
      setScanError(
        err?.name === "NotAllowedError"
          ? "Camera permission denied. Upload the QR image or enter the token manually below."
          : err?.message || "Unable to open device camera for QR scanning."
      );
    }
  };

  const handleQrImageUpload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setScanError("");
    setScanMessage("");

    try {
      const [{ default: jsQR }] = await Promise.all([import("jsqr")]);
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error("Unable to read QR image file"));
        reader.readAsDataURL(file);
      });

      const img = await new Promise((resolve, reject) => {
        const element = new Image();
        element.onload = () => resolve(element);
        element.onerror = () => reject(new Error("Uploaded file is not a readable image"));
        element.src = dataUrl;
      });

      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);

      const decoded = jsQR(imageData.data, imageData.width, imageData.height);
      if (!decoded?.data) {
        setScanError("No readable QR code found in the uploaded image.");
        return;
      }

      setQrPayload(decoded.data);
      setScanMessage("QR code decoded from uploaded image. Submit to verify on backend.");
    } catch (err) {
      setScanError(err?.message || "Unable to decode uploaded QR image.");
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setScanError("");
    if (!qrPayload.trim()) {
      setScanError("Scan or enter the single-use QR payload first.");
      return;
    }

    try {
      await onSubmitQr?.({
        qrPayload: qrPayload.trim(),
        notes: notes.trim() || undefined,
      });
      setQrPayload("");
      setNotes("");
      setScanMessage("");
    } catch (err) {
      setScanError(err?.message || "QR verification failed.");
    }
  };

  return (
    <form onSubmit={handleSubmit} className="stack-sm">
      <div className="row-wrap">
        {!cameraActive ? (
          <Button variant="outline" size="sm" onClick={handleStartCameraScan}>
            Scan {purposeLabel} QR (Camera)
          </Button>
        ) : (
          <Button variant="terracotta" size="sm" onClick={stopCamera}>
            Stop Camera
          </Button>
        )}

        <label
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.4rem",
            padding: "0.42rem 0.78rem",
            borderRadius: "var(--radius-sm)",
            border: "1px solid var(--border-strong)",
            fontSize: "0.84rem",
            fontWeight: 600,
            cursor: "pointer",
            backgroundColor: "var(--bg-surface)",
          }}
        >
          Upload QR Image
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleQrImageUpload}
            style={{ display: "none" }}
          />
        </label>
      </div>

      {cameraActive && (
        <video
          ref={videoRef}
          muted
          playsInline
          style={{
            width: "100%",
            maxHeight: "220px",
            borderRadius: "var(--radius-md)",
            backgroundColor: "#111",
          }}
        />
      )}

      {scanMessage && (
        <p className="text-xs" style={{ color: "var(--color-forest)", fontWeight: 600 }}>
          {scanMessage}
        </p>
      )}
      {scanError && (
        <div className="alert-banner alert-banner--terracotta" role="alert">
          <p className="text-xs text-secondary">{scanError}</p>
        </div>
      )}

      <Input
        label={`${purposeLabel} QR Payload`}
        placeholder="SFQR1:PICKUP:<deliveryId>:<token>"
        value={qrPayload}
        onChange={(e) => setQrPayload(e.target.value)}
        required
      />

      <Input
        label="Handoff Condition Notes (Optional)"
        placeholder="e.g., Seals intact, insulated crate loaded"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
      />

      <Button type="submit" variant="primary" size="sm" disabled={isBusy}>
        {isBusy ? "Verifying QR..." : submitLabel}
      </Button>
    </form>
  );
}
