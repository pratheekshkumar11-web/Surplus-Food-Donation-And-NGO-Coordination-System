import { useState } from "react";
import { formatDateTime } from "../../utils/donationFormatters.js";
import { Badge } from "../ui/Badge.jsx";
import Button from "../ui/Button.jsx";
import { Card } from "../ui/Card.jsx";

export default function QrCodePanel({
  title,
  description,
  qr,
  confirmed,
  usedAt,
}) {
  const [copied, setCopied] = useState(false);

  const handleCopyPayload = async () => {
    if (!qr?.payload || typeof navigator === "undefined" || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(qr.payload);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked in non-HTTPS contexts cleanly ignored
    }
  };

  if (confirmed) {
    return (
      <Card variant="mint" className="stack-sm">
        <div className="row-between">
          <strong className="text-sm">{title}</strong>
          <Badge variant="forest">Verified &amp; Consumed</Badge>
        </div>
        <p className="text-xs text-secondary">
          Single-use QR code verified on {formatDateTime(usedAt)}. Replay is blocked.
        </p>
      </Card>
    );
  }

  if (!qr) {
    return (
      <Card variant="subtle" className="stack-sm">
        <strong className="text-sm">{title}</strong>
        <p className="text-xs text-muted">
          QR token becomes available once a volunteer is assigned to this delivery.
        </p>
      </Card>
    );
  }

  return (
    <Card variant="subtle" className="qr-card stack-sm">
      <div className="row-between">
        <strong className="text-sm">{title}</strong>
        <Badge variant="sage">Single-Use Token</Badge>
      </div>
      <p className="text-xs text-secondary">{description}</p>

      <div className="qr-card__body">
        <img
          src={qr.dataUrl}
          alt={title}
          className="qr-card__image"
          width={168}
          height={168}
        />
        <div className="stack-sm" style={{ flex: 1, minWidth: 0 }}>
          <span className="text-xs text-muted">Signed Verification Token</span>
          <code className="qr-card__code">{qr.payload}</code>
          <div className="row-wrap">
            <Button variant="outline" size="sm" onClick={handleCopyPayload}>
              {copied ? "Copied Token" : "Copy QR Payload"}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              href={qr.dataUrl}
              download={`${qr.purpose?.toLowerCase() || "handoff"}-qr-${qr.deliveryId}.png`}
            >
              Download QR PNG
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}
