"use client";

import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { AlertTriangle, Download, QrCode } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PUBLIC_APP_URL } from "@/lib/env";

interface QrCodeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  slug: string;
  title: string;
  campaignUtmKey?: string | null;
}

export function QrCodeDialog({
  open,
  onOpenChange,
  slug,
  title,
  campaignUtmKey,
}: QrCodeDialogProps) {
  const [pngUrl, setPngUrl] = useState<string>("");
  const [svgMarkup, setSvgMarkup] = useState<string>("");

  const targetUrl = useMemo(() => {
    const base = PUBLIC_APP_URL.replace(/\/+$/, "");
    const u = new URL(`${base}/lp/${slug}`);
    u.searchParams.set("utm_source", "qr");
    u.searchParams.set("utm_medium", "offline_qr");
    if (campaignUtmKey) {
      u.searchParams.set("utm_campaign", campaignUtmKey);
    }
    return u.toString();
  }, [slug, campaignUtmKey]);

  const isLocalhost = useMemo(() => {
    try {
      const parsed = new URL(PUBLIC_APP_URL);
      return (
        parsed.hostname === "localhost" ||
        parsed.hostname === "127.0.0.1" ||
        parsed.hostname === "0.0.0.0"
      );
    } catch {
      return true;
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    let active = true;

    void QRCode.toDataURL(targetUrl, {
      width: 320,
      margin: 2,
      color: { dark: "#1e1c18", light: "#ffffff" },
    }).then((dataUrl) => {
      if (active) setPngUrl(dataUrl);
    });

    void QRCode.toString(targetUrl, {
      type: "svg",
      margin: 2,
      color: { dark: "#1e1c18", light: "#ffffff" },
    }).then((svg) => {
      if (active) setSvgMarkup(svg);
    });

    return () => {
      active = false;
    };
  }, [open, targetUrl]);

  const handleDownloadPng = () => {
    if (!pngUrl) return;
    const a = document.createElement("a");
    a.href = pngUrl;
    a.download = `qr-${slug}.png`;
    a.click();
  };

  const handleDownloadSvg = () => {
    if (!svgMarkup) return;
    const blob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `qr-${slug}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <QrCode className="h-4 w-4 text-accent" />
            Landing Page QR Code
          </DialogTitle>
          <DialogDescription>
            {title} — includes <code>utm_source=qr</code> for standee &amp; print
            attribution.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {isLocalhost && (
            <div className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-xs text-foreground">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
              <span>
                <strong>Localhost warning:</strong>{" "}
                <code>NEXT_PUBLIC_APP_URL</code> points to{" "}
                <code>{PUBLIC_APP_URL}</code>. Phones scanning this QR cannot
                reach localhost — update <code>NEXT_PUBLIC_APP_URL</code> to your
                public HTTPS domain before printing.
              </span>
            </div>
          )}

          <div className="flex justify-center rounded-lg border border-border bg-white p-4">
            {pngUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={pngUrl}
                alt={`QR code for ${slug}`}
                className="h-56 w-56"
              />
            ) : (
              <div className="flex h-56 w-56 items-center justify-center text-xs text-muted-foreground">
                Generating QR...
              </div>
            )}
          </div>

          <div className="rounded border border-border bg-muted/40 p-2 text-[11px] font-mono break-all text-muted-foreground">
            {targetUrl}
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={!svgMarkup}
            onClick={handleDownloadSvg}
          >
            <Download className="h-3.5 w-3.5" />
            Download SVG
          </Button>
          <Button
            type="button"
            disabled={!pngUrl}
            onClick={handleDownloadPng}
          >
            <Download className="h-3.5 w-3.5" />
            Download PNG
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
