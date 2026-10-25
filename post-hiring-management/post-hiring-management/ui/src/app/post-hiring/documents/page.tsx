"use client";

import React, { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { format } from "date-fns";
import {
  ShieldCheck,
  Search,
  RefreshCw,
  Eye,
  CheckCircle2,
  XCircle,
  MessageSquare,
  FileText,
  CreditCard,
  GraduationCap,
  Paperclip,
  Loader2,
  Filter,
} from "lucide-react";

import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { DocumentViewer } from "@/components/ui/document-viewer";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import {
  fetchDocuments,
  updateDocument,
  type DocumentVerification,
} from "@/lib/api/endpoints";

// ── Document type icon mapping ───────────────────────────────────────
function DocTypeIcon({ type }: { type: string }) {
  switch (type) {
    case "CNIC":
      return <CreditCard className="h-4 w-4 text-blue-500" />;
    case "Degree":
      return <GraduationCap className="h-4 w-4 text-purple-500" />;
    case "Resume":
      return <FileText className="h-4 w-4 text-teal-500" />;
    default:
      return <Paperclip className="h-4 w-4 text-gray-400" />;
  }
}

// ── Document type badge color ────────────────────────────────────────
function DocTypeBadge({ type }: { type: string }) {
  const colorMap: Record<string, string> = {
    CNIC: "bg-blue-50 text-blue-700 border-blue-200",
    Degree: "bg-purple-50 text-purple-700 border-purple-200",
    Resume: "bg-teal-50 text-teal-700 border-teal-200",
    Other: "bg-gray-50 text-gray-600 border-gray-200",
  };
  return (
    <div
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${
        colorMap[type] || colorMap.Other
      }`}
    >
      <DocTypeIcon type={type} />
      {type}
    </div>
  );
}

// ── Main Page Component ──────────────────────────────────────────────
export default function DocumentsPage() {
  const [documents, setDocuments] = useState<DocumentVerification[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [typeFilter, setTypeFilter] = useState<string>("all");

  // Viewer state
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerDoc, setViewerDoc] = useState<DocumentVerification | null>(null);

  // Review dialog state
  const [reviewDialogOpen, setReviewDialogOpen] = useState(false);
  const [reviewDoc, setReviewDoc] = useState<DocumentVerification | null>(null);
  const [reviewAction, setReviewAction] = useState<"Verified" | "Rejected">(
    "Verified"
  );
  const [reviewRemarks, setReviewRemarks] = useState("");
  const [reviewSubmitting, setReviewSubmitting] = useState(false);

  // Inline action loading
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  // ── Load documents ───────────────────────────────────────────────
  const loadDocuments = useCallback(async () => {
    setLoading(true);
    try {
      // Fetch all documents (no candidate_id filter — HR sees all)
      const data = await fetchDocuments();
      setDocuments(data);
    } catch {
      // API not available — keep empty
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  // ── Open viewer ──────────────────────────────────────────────────
  const openViewer = (doc: DocumentVerification) => {
    setViewerDoc(doc);
    setViewerOpen(true);
  };

  // ── Open review dialog ───────────────────────────────────────────
  const openReviewDialog = (
    doc: DocumentVerification,
    action: "Verified" | "Rejected"
  ) => {
    setReviewDoc(doc);
    setReviewAction(action);
    setReviewRemarks("");
    setReviewDialogOpen(true);
  };

  // ── Submit review ────────────────────────────────────────────────
  const submitReview = async () => {
    if (!reviewDoc) return;
    setReviewSubmitting(true);
    try {
      await updateDocument(reviewDoc.id, {
        verification_status: reviewAction,
        hr_remarks: reviewRemarks || undefined,
      });
      toast.success(
        reviewAction === "Verified"
          ? "Document approved"
          : "Document rejected",
        {
          description: `${reviewDoc.document_type} has been marked as ${reviewAction}.`,
        }
      );
      setReviewDialogOpen(false);
      setViewerOpen(false);
      loadDocuments();
    } catch {
      toast.error("Failed to update document status");
    } finally {
      setReviewSubmitting(false);
    }
  };

  // ── Quick approve/reject (inline) ────────────────────────────────
  const handleQuickAction = async (
    doc: DocumentVerification,
    action: "Verified" | "Rejected"
  ) => {
    setActionLoadingId(doc.id);
    try {
      await updateDocument(doc.id, {
        verification_status: action,
      });
      toast.success(
        action === "Verified" ? "Document approved" : "Document rejected"
      );
      loadDocuments();
    } catch {
      toast.error("Failed to update document status");
    } finally {
      setActionLoadingId(null);
    }
  };

  // ── Filter documents ─────────────────────────────────────────────
  const filteredDocuments = documents.filter((doc) => {
    // Status filter
    if (statusFilter !== "all" && doc.verification_status !== statusFilter)
      return false;

    // Type filter
    if (typeFilter !== "all" && doc.document_type !== typeFilter) return false;

    // Search
    if (searchQuery) {
      const lower = searchQuery.toLowerCase();
      return (
        doc.candidate_name?.toLowerCase().includes(lower) ||
        doc.document_type.toLowerCase().includes(lower) ||
        doc.candidate_id.toLowerCase().includes(lower)
      );
    }

    return true;
  });

  // ── Stats ────────────────────────────────────────────────────────
  const stats = {
    total: documents.length,
    pending: documents.filter((d) => d.verification_status === "Pending")
      .length,
    verified: documents.filter((d) => d.verification_status === "Verified")
      .length,
    rejected: documents.filter((d) => d.verification_status === "Rejected")
      .length,
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* ── Page Header ──────────────────────────────────────────── */}
      <PageHeader
        title="Document Verification"
        description="Review and verify candidate-uploaded documents"
        icon={ShieldCheck}
      />

      {/* ── Status Summary Cards ─────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          {
            label: "Total Documents",
            count: stats.total,
            color: "bg-slate-100 text-slate-700",
            icon: Paperclip,
          },
          {
            label: "Pending Review",
            count: stats.pending,
            color: "bg-amber-50 text-amber-700",
            icon: ShieldCheck,
          },
          {
            label: "Verified",
            count: stats.verified,
            color: "bg-emerald-50 text-emerald-700",
            icon: CheckCircle2,
          },
          {
            label: "Rejected",
            count: stats.rejected,
            color: "bg-red-50 text-red-700",
            icon: XCircle,
          },
        ].map((stat) => (
          <Card
            key={stat.label}
            className="border-0 shadow-sm card-hover cursor-default"
          >
            <CardContent className="flex items-center gap-3 p-4">
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-xl ${stat.color}`}
              >
                {loading ? (
                  <Skeleton className="h-5 w-5 rounded" />
                ) : (
                  <stat.icon className="h-5 w-5" />
                )}
              </div>
              <div>
                <p className="text-xl font-bold">
                  {loading ? <Skeleton className="h-5 w-8" /> : stat.count}
                </p>
                <p className="text-xs text-muted-foreground">{stat.label}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* ── Filters ──────────────────────────────────────────────── */}
      <Card className="border-0 shadow-sm">
        <CardContent className="flex flex-col sm:flex-row items-start sm:items-center gap-3 p-4">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              id="search-documents"
              placeholder="Search by candidate name or ID…"
              className="pl-9"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-muted-foreground shrink-0" />
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[140px]" id="status-filter">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="Pending">Pending</SelectItem>
                <SelectItem value="Verified">Verified</SelectItem>
                <SelectItem value="Rejected">Rejected</SelectItem>
              </SelectContent>
            </Select>

            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger className="w-[130px]" id="type-filter">
                <SelectValue placeholder="Type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Types</SelectItem>
                <SelectItem value="CNIC">CNIC</SelectItem>
                <SelectItem value="Resume">Resume</SelectItem>
                <SelectItem value="Degree">Degree</SelectItem>
                <SelectItem value="Other">Other</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={loadDocuments}
            className="shrink-0"
            id="refresh-docs-btn"
          >
            <RefreshCw className="mr-2 h-3.5 w-3.5" />
            Refresh
          </Button>
        </CardContent>
      </Card>

      {/* ── Data Table ───────────────────────────────────────────── */}
      <Card className="border-0 shadow-sm overflow-hidden">
        {loading ? (
          <CardContent className="p-0">
            <div className="space-y-0">
              <div className="flex items-center gap-4 p-4 border-b bg-muted/30">
                {[...Array(6)].map((_, i) => (
                  <Skeleton key={i} className="h-4 flex-1" />
                ))}
              </div>
              {[...Array(5)].map((_, i) => (
                <div
                  key={i}
                  className="flex items-center gap-4 p-4 border-b last:border-0"
                >
                  {[...Array(6)].map((_, j) => (
                    <Skeleton key={j} className="h-4 flex-1" />
                  ))}
                </div>
              ))}
            </div>
          </CardContent>
        ) : filteredDocuments.length === 0 ? (
          <EmptyState
            icon={
              <ShieldCheck className="h-8 w-8 text-muted-foreground" />
            }
            title={
              searchQuery || statusFilter !== "all" || typeFilter !== "all"
                ? "No matching documents"
                : "No documents to verify"
            }
            description={
              searchQuery || statusFilter !== "all" || typeFilter !== "all"
                ? "Try adjusting your search or filter criteria."
                : "Documents uploaded by candidates during pre-boarding will appear here for HR review."
            }
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/30 hover:bg-muted/30">
                <TableHead className="font-semibold">Candidate</TableHead>
                <TableHead className="font-semibold">Document Type</TableHead>
                <TableHead className="font-semibold">Status</TableHead>
                <TableHead className="font-semibold">HR Remarks</TableHead>
                <TableHead className="font-semibold">Uploaded</TableHead>
                <TableHead className="font-semibold text-right">
                  Actions
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredDocuments.map((doc) => (
                <TableRow key={doc.id} className="group">
                  {/* Candidate */}
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-purple-100 to-blue-100 text-xs font-bold text-purple-700 shrink-0">
                        {doc.candidate_name
                          ? doc.candidate_name
                              .split(" ")
                              .map((n) => n[0])
                              .join("")
                              .toUpperCase()
                          : "?"}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">
                          {doc.candidate_name || "Unknown Candidate"}
                        </p>
                        <p className="text-xs text-muted-foreground truncate font-mono">
                          {doc.candidate_id.slice(0, 8)}…
                        </p>
                      </div>
                    </div>
                  </TableCell>

                  {/* Document type */}
                  <TableCell>
                    <DocTypeBadge type={doc.document_type} />
                  </TableCell>

                  {/* Status */}
                  <TableCell>
                    <StatusBadge status={doc.verification_status} />
                  </TableCell>

                  {/* HR Remarks */}
                  <TableCell>
                    {doc.hr_remarks ? (
                      <p className="text-sm text-muted-foreground max-w-[200px] truncate">
                        {doc.hr_remarks}
                      </p>
                    ) : (
                      <span className="text-xs text-muted-foreground/60">
                        —
                      </span>
                    )}
                  </TableCell>

                  {/* Uploaded Date */}
                  <TableCell>
                    <span className="text-sm text-muted-foreground">
                      {format(new Date(doc.created_at), "dd MMM yyyy")}
                    </span>
                  </TableCell>

                  {/* Actions */}
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      {/* View document */}
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 text-xs"
                        onClick={() => openViewer(doc)}
                        id={`view-doc-${doc.id}`}
                      >
                        <Eye className="mr-1.5 h-3.5 w-3.5" />
                        View
                      </Button>

                      {/* Approve / Reject — only show for Pending docs */}
                      {doc.verification_status === "Pending" && (
                        <>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 text-xs text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50"
                            onClick={() => handleQuickAction(doc, "Verified")}
                            disabled={actionLoadingId === doc.id}
                            id={`approve-doc-${doc.id}`}
                          >
                            {actionLoadingId === doc.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                            )}
                            Approve
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 text-xs text-red-500 hover:text-red-600 hover:bg-red-50"
                            onClick={() => openReviewDialog(doc, "Rejected")}
                            disabled={actionLoadingId === doc.id}
                            id={`reject-doc-${doc.id}`}
                          >
                            <XCircle className="mr-1 h-3.5 w-3.5" />
                            Reject
                          </Button>
                        </>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      {/* ── Results count ────────────────────────────────────────── */}
      {!loading && filteredDocuments.length > 0 && (
        <p className="text-xs text-muted-foreground text-center">
          Showing {filteredDocuments.length} of {documents.length} document
          {documents.length !== 1 ? "s" : ""}
        </p>
      )}

      {/* ── Document Viewer Dialog ────────────────────────────────── */}
      {viewerDoc && (
        <DocumentViewer
          url={viewerDoc.file_url}
          title={`${viewerDoc.document_type} — ${viewerDoc.candidate_name || "Candidate"}`}
          open={viewerOpen}
          onOpenChange={setViewerOpen}
          footer={
            viewerDoc.verification_status === "Pending" ? (
              <div className="flex items-center justify-between">
                <p className="text-xs text-muted-foreground">
                  Review this document and approve or reject it.
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-red-500 border-red-200 hover:bg-red-50 hover:text-red-600"
                    onClick={() => openReviewDialog(viewerDoc, "Rejected")}
                    id="viewer-reject-btn"
                  >
                    <XCircle className="mr-1.5 h-3.5 w-3.5" />
                    Reject
                  </Button>
                  <Button
                    size="sm"
                    className="bg-emerald-600 hover:bg-emerald-700 text-white"
                    onClick={() => openReviewDialog(viewerDoc, "Verified")}
                    id="viewer-approve-btn"
                  >
                    <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                    Approve
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-sm">
                <StatusBadge status={viewerDoc.verification_status} />
                {viewerDoc.hr_remarks && (
                  <span className="text-muted-foreground">
                    — {viewerDoc.hr_remarks}
                  </span>
                )}
              </div>
            )
          }
        />
      )}

      {/* ── Review Dialog (with remarks) ──────────────────────────── */}
      <Dialog open={reviewDialogOpen} onOpenChange={setReviewDialogOpen}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {reviewAction === "Verified" ? (
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                </div>
              ) : (
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-100">
                  <XCircle className="h-4 w-4 text-red-500" />
                </div>
              )}
              {reviewAction === "Verified"
                ? "Approve Document"
                : "Reject Document"}
            </DialogTitle>
            <DialogDescription>
              {reviewAction === "Verified"
                ? "Confirm that this document has been verified and meets requirements."
                : "Provide a reason for rejecting this document. The candidate will be able to re-upload."}
            </DialogDescription>
          </DialogHeader>

          {reviewDoc && (
            <div className="space-y-4 pt-2">
              {/* Document info summary */}
              <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50">
                <DocTypeIcon type={reviewDoc.document_type} />
                <div>
                  <p className="text-sm font-medium">
                    {reviewDoc.document_type}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {reviewDoc.candidate_name || "Unknown Candidate"}
                  </p>
                </div>
              </div>

              {/* Remarks */}
              <div className="space-y-2">
                <Label
                  htmlFor="hr-remarks"
                  className="flex items-center gap-1.5"
                >
                  <MessageSquare className="h-3.5 w-3.5 text-muted-foreground" />
                  HR Remarks{" "}
                  <span className="text-muted-foreground font-normal">
                    ({reviewAction === "Rejected" ? "recommended" : "optional"})
                  </span>
                </Label>
                <textarea
                  id="hr-remarks"
                  className="flex min-h-[80px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 resize-none"
                  placeholder={
                    reviewAction === "Rejected"
                      ? "e.g. Document is blurry, please re-upload a clear scan…"
                      : "e.g. Document verified against original records."
                  }
                  value={reviewRemarks}
                  onChange={(e) => setReviewRemarks(e.target.value)}
                  maxLength={500}
                />
                <p className="text-xs text-muted-foreground text-right">
                  {reviewRemarks.length}/500
                </p>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setReviewDialogOpen(false)}
              disabled={reviewSubmitting}
            >
              Cancel
            </Button>
            <Button
              onClick={submitReview}
              disabled={reviewSubmitting}
              className={
                reviewAction === "Verified"
                  ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                  : "bg-red-500 hover:bg-red-600 text-white"
              }
            >
              {reviewSubmitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Submitting…
                </>
              ) : reviewAction === "Verified" ? (
                <>
                  <CheckCircle2 className="mr-2 h-4 w-4" />
                  Approve Document
                </>
              ) : (
                <>
                  <XCircle className="mr-2 h-4 w-4" />
                  Reject Document
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
