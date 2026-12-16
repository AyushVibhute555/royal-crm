"use client";

import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { AlertTriangle, Copy, Download, QrCode } from "lucide-react";
import { toast } from "sonner";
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

export function EventQrDialog({
  open,
  onOpenChange,
  title,
  subtitle,
  checkinPath,
  filePrefix,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle?: string;
  checkinPath: string;
  filePrefix: string;
}) {
  const [pngUrl, setPngUrl] = useState("");
  const [svgMarkup, setSvgMarkup] = useState("");

  const targetUrl = useMemo(() => {
    const base = PUBLIC_APP_URL.replace(/\/+$/, "");
    const cleanPath = checkinPath.startsWith("/") ? checkinPath : `/${checkinPath}`;
    return `${base}${cleanPath}`;
  }, [checkinPath]);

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
    }).then((url) => {
      if (active) setPngUrl(url);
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
    a.download = `${filePrefix}.png`;
    a.click();
  };

  const handleDownloadSvg = () => {
    if (!svgMarkup) return;
    const blob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${filePrefix}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(targetUrl);
      toast.success("Check-in link copied");
    } catch {
      toast.error("Copy failed");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <QrCode className="h-4 w-4 text-primary" />
            {title}
          </DialogTitle>
          <DialogDescription>
            {subtitle ?? "Scan at the event registration desk for instant QR check-in."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-1">
          {isLocalhost && (
            <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-800 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <strong>Localhost URL:</strong> Set <code>APP_URL</code> /{" "}
                <code>NEXT_PUBLIC_APP_URL</code> to your public domain before printing standees.
              </div>
            </div>
          )}

          <div className="flex justify-center rounded-xl border border-border bg-white p-4">
            {pngUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={pngUrl} alt={`QR code for ${title}`} className="h-56 w-56" />
            ) : (
              <div className="flex h-56 w-56 items-center justify-center text-xs text-muted-foreground">
                Generating QR...
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 rounded border border-border bg-muted/40 px-2.5 py-1.5 text-[11px] font-mono break-all">
            <span className="flex-1">{targetUrl}</span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-6 px-1.5"
              onClick={() => void handleCopy()}
              aria-label="Copy check-in link"
            >
              <Copy className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDownloadPng}
              disabled={!pngUrl}
            >
              <Download className="mr-1.5 h-3.5 w-3.5" />
              PNG
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDownloadSvg}
              disabled={!svgMarkup}
            >
              <Download className="mr-1.5 h-3.5 w-3.5" />
              SVG
            </Button>
          </div>
          <Button type="button" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
