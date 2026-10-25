"use client";

import React, { useState } from "react";
import {
  FileText,
  Image as ImageIcon,
  Loader2,
  AlertTriangle,
  ExternalLink,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

interface DocumentViewerProps {
  /** Supabase Storage URL (signed or public) for the document */
  url: string;
  /** Document title displayed in the dialog header */
  title: string;
  /** Whether the dialog is open */
  open: boolean;
  /** Callback to toggle dialog open/close */
  onOpenChange: (open: boolean) => void;
  /** Optional footer content (e.g. Approve/Reject buttons) */
  footer?: React.ReactNode;
}

/** Determine file type from URL */
function getFileType(url: string): "pdf" | "image" | "unknown" {
  const lower = url.toLowerCase().split("?")[0]; // strip query params
  if (lower.endsWith(".pdf")) return "pdf";
  if (
    lower.endsWith(".png") ||
    lower.endsWith(".jpg") ||
    lower.endsWith(".jpeg") ||
    lower.endsWith(".gif") ||
    lower.endsWith(".webp") ||
    lower.endsWith(".svg")
  )
    return "image";
  // Try to detect from content-type hints in the URL
  if (lower.includes("pdf")) return "pdf";
  if (lower.includes("image") || lower.includes("png") || lower.includes("jpg"))
    return "image";
  return "unknown";
}

/**
 * Reusable Document Viewer component.
 *
 * Renders PDFs in an embedded iframe/object viewer and images in an
 * `<img>` tag. Handles loading states, zoom for images, and provides
 * a fallback UI for unrecognized file types.
 */
export function DocumentViewer({
  url,
  title,
  open,
  onOpenChange,
  footer,
}: DocumentViewerProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [imageZoom, setImageZoom] = useState(1);

  const fileType = getFileType(url);

  const handleLoad = () => {
    setLoading(false);
    setError(false);
  };

  const handleError = () => {
    setLoading(false);
    setError(true);
  };

  // Reset state when dialog opens/closes
  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      setLoading(true);
      setError(false);
      setImageZoom(1);
    }
    onOpenChange(nextOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-[800px] max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            {fileType === "pdf" ? (
              <FileText className="h-4 w-4 text-red-500" />
            ) : fileType === "image" ? (
              <ImageIcon className="h-4 w-4 text-blue-500" />
            ) : (
              <FileText className="h-4 w-4 text-muted-foreground" />
            )}
            {title}
          </DialogTitle>
          <DialogDescription className="sr-only">
            Preview of {title}
          </DialogDescription>
        </DialogHeader>

        {/* ── Document Preview ────────────────────────────────────── */}
        <div className="relative flex-1 min-h-[400px] max-h-[60vh] rounded-lg border bg-muted/30 overflow-hidden">
          {/* Loading overlay */}
          {loading && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-background/80 backdrop-blur-sm">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-sm text-muted-foreground">
                Loading document…
              </p>
            </div>
          )}

          {/* Error state */}
          {error && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50">
                <AlertTriangle className="h-7 w-7 text-amber-500" />
              </div>
              <p className="text-sm font-medium text-foreground">
                Unable to preview this file
              </p>
              <p className="text-xs text-muted-foreground max-w-xs text-center">
                The file format may not be supported for inline preview. Try
                opening it directly.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => window.open(url, "_blank")}
              >
                <ExternalLink className="mr-2 h-3.5 w-3.5" />
                Open in new tab
              </Button>
            </div>
          )}

          {/* PDF viewer */}
          {fileType === "pdf" && !error && (
            <iframe
              src={`${url}#toolbar=1&navpanes=0`}
              className="w-full h-full min-h-[400px]"
              title={title}
              onLoad={handleLoad}
              onError={handleError}
              style={{ border: "none" }}
            />
          )}

          {/* Image viewer */}
          {fileType === "image" && !error && (
            <div className="w-full h-full overflow-auto flex items-center justify-center p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={url}
                alt={title}
                onLoad={handleLoad}
                onError={handleError}
                className="max-w-full transition-transform duration-200 rounded-md"
                style={{ transform: `scale(${imageZoom})` }}
              />
            </div>
          )}

          {/* Unknown type */}
          {fileType === "unknown" && !error && (
            <div className="flex flex-col items-center justify-center h-full gap-3">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-muted">
                <FileText className="h-7 w-7 text-muted-foreground" />
              </div>
              <p className="text-sm font-medium text-foreground">
                Preview not available
              </p>
              <p className="text-xs text-muted-foreground max-w-xs text-center">
                This file type cannot be previewed inline. Open it directly to
                view.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setLoading(false);
                  window.open(url, "_blank");
                }}
              >
                <ExternalLink className="mr-2 h-3.5 w-3.5" />
                Open in new tab
              </Button>
            </div>
          )}
        </div>

        {/* ── Image zoom controls ─────────────────────────────────── */}
        {fileType === "image" && !error && !loading && (
          <div className="flex items-center justify-center gap-2">
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8"
              onClick={() => setImageZoom((z) => Math.max(0.25, z - 0.25))}
              disabled={imageZoom <= 0.25}
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </Button>
            <span className="text-xs font-medium text-muted-foreground min-w-[3rem] text-center">
              {Math.round(imageZoom * 100)}%
            </span>
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8"
              onClick={() => setImageZoom((z) => Math.min(3, z + 0.25))}
              disabled={imageZoom >= 3}
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-8 text-xs ml-2"
              onClick={() => window.open(url, "_blank")}
            >
              <ExternalLink className="mr-1.5 h-3 w-3" />
              Open original
            </Button>
          </div>
        )}

        {/* ── Footer (action buttons) ─────────────────────────────── */}
        {footer && <div className="pt-2 border-t">{footer}</div>}
      </DialogContent>
    </Dialog>
  );
}
