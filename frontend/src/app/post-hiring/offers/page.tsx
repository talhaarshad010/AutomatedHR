"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { format } from "date-fns";
import { toast } from "sonner";
import apiClient from "@/lib/api/client";
import {
  FileText,
  Plus,
  Download,
  RefreshCw,
  Search,
  DollarSign,
  Calendar,
  Briefcase,
  Building2,
  User,
  Mail,
  MailX,
  MailCheck,
  Clock,
  Loader2,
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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
  fetchOffers,
  createOffer,
  resendOfferEmail,
  getOfferPdfUrl,
  updateOfferStatus,
  type Offer,
  type OfferCreate,
} from "@/lib/api/endpoints";

// ── Zod schema for form validation ──────────────────────────────────
const offerFormSchema = z
  .object({
    candidate_id: z.string().min(1, "Candidate ID is required"),
    salary: z.coerce
      .number()
      .positive("Salary must be greater than 0")
      .min(1, "Salary is required"),
    designation: z
      .string()
      .min(1, "Designation is required")
      .max(150, "Designation must be 150 characters or less"),
    department: z
      .string()
      .min(1, "Department is required")
      .max(100, "Department must be 100 characters or less"),
    joining_date: z.string().min(1, "Joining date is required"),
    expiry_date: z.string().min(1, "Expiry date is required"),
  })
  .refine(
    (data) => {
      const today = new Date().toISOString().split("T")[0];
      return data.expiry_date > today;
    },
    { message: "Expiry date must be in the future", path: ["expiry_date"] }
  )
  .refine(
    (data) => {
      const today = new Date().toISOString().split("T")[0];
      return data.joining_date >= today;
    },
    {
      message: "Joining date cannot be in the past",
      path: ["joining_date"],
    }
  )
  .refine(
    (data) => {
      return data.expiry_date > data.joining_date;
    },
    {
      message: "Expiry date must be after joining date",
      path: ["expiry_date"],
    }
  );

type OfferFormValues = z.infer<typeof offerFormSchema>;

// ── Email status icon mapping ────────────────────────────────────────
function EmailStatusIcon({ status }: { status: string }) {
  switch (status) {
    case "Sent":
      return (
        <div className="flex items-center gap-1.5 text-emerald-600">
          <MailCheck className="h-3.5 w-3.5" />
          <span className="text-xs font-medium">Sent</span>
        </div>
      );
    case "Failed":
      return (
        <div className="flex items-center gap-1.5 text-red-500">
          <MailX className="h-3.5 w-3.5" />
          <span className="text-xs font-medium">Failed</span>
        </div>
      );
    default:
      return (
        <div className="flex items-center gap-1.5 text-amber-500">
          <Clock className="h-3.5 w-3.5" />
          <span className="text-xs font-medium">Pending</span>
        </div>
      );
  }
}

// ── Format currency ──────────────────────────────────────────────────
function formatSalary(amount: number): string {
  return new Intl.NumberFormat("en-PK", {
    style: "currency",
    currency: "PKR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

// ── Main Page Component ──────────────────────────────────────────────
export default function OffersPage() {
  const [candidateOptions, setCandidateOptions] = useState<{ id: string; first_name: string; last_name: string; email: string; applied_job: string | null }[]>([]);
  useEffect(() => {
    apiClient.get("/post-hiring/candidates").then(({ data }) => setCandidateOptions(data)).catch(() => setCandidateOptions([]));
  }, []);

  const [offers, setOffers] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  // ── React Hook Form ──────────────────────────────────────────────
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<OfferFormValues>({
    resolver: zodResolver(offerFormSchema),
    defaultValues: {
      candidate_id: "",
      salary: undefined,
      designation: "",
      department: "",
      joining_date: "",
      expiry_date: "",
    },
  });

  // ── Load offers ──────────────────────────────────────────────────
  const loadOffers = useCallback(async () => {
    setLoading(true);
    try {
      const filter =
        statusFilter !== "all" ? statusFilter : undefined;
      const data = await fetchOffers(filter);
      setOffers(data);
    } catch {
      // API not available — keep empty
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadOffers();
  }, [loadOffers]);

  // ── Create offer ─────────────────────────────────────────────────
  const onSubmit = async (values: OfferFormValues) => {
    setSubmitting(true);
    try {
      const payload: OfferCreate = {
        candidate_id: values.candidate_id,
        salary: values.salary,
        joining_date: values.joining_date,
        expiry_date: values.expiry_date,
        designation: values.designation,
        department: values.department,
      };
      await createOffer(payload);
      toast.success("Offer created successfully", {
        description: "The offer letter has been generated and email queued.",
      });
      setDialogOpen(false);
      reset();
      loadOffers();
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Failed to create offer";
      toast.error("Error creating offer", { description: message });
    } finally {
      setSubmitting(false);
    }
  };

  // ── Resend email ─────────────────────────────────────────────────
  const handleResendEmail = async (offerId: string) => {
    setResendingId(offerId);
    try {
      await resendOfferEmail(offerId);
      toast.success("Email resent", {
        description: "The offer email has been queued for delivery.",
      });
      loadOffers();
    } catch {
      toast.error("Failed to resend email");
    } finally {
      setResendingId(null);
    }
  };

  // ── Download PDF ─────────────────────────────────────────────────
  const handleDownloadPdf = async (offerId: string) => {
    setDownloadingId(offerId);
    try {
      const url = await getOfferPdfUrl(offerId);
      window.open(url, "_blank");
    } catch {
      toast.error("Failed to get offer PDF URL");
    } finally {
      setDownloadingId(null);
    }
  };

  // ── Update offer status ──────────────────────────────────────────
  const handleStatusChange = async (
    offerId: string,
    newStatus: string
  ) => {
    try {
      await updateOfferStatus(offerId, newStatus);
      toast.success(`Offer marked as ${newStatus}`);
      loadOffers();
    } catch {
      toast.error("Failed to update offer status");
    }
  };

  // ── Filter offers by search query ────────────────────────────────
  const filteredOffers = offers.filter((offer) => {
    const searchLower = searchQuery.toLowerCase();
    return (
      offer.candidate_name?.toLowerCase().includes(searchLower) ||
      offer.candidate_email?.toLowerCase().includes(searchLower) ||
      offer.designation?.toLowerCase().includes(searchLower) ||
      offer.department?.toLowerCase().includes(searchLower) ||
      offer.candidate_id.toLowerCase().includes(searchLower)
    );
  });

  // ── Stat counts ──────────────────────────────────────────────────
  const stats = {
    total: offers.length,
    draft: offers.filter((o) => o.status === "Draft").length,
    sent: offers.filter((o) => o.status === "Sent").length,
    accepted: offers.filter((o) => o.status === "Accepted").length,
    rejected: offers.filter((o) => o.status === "Rejected").length,
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* ── Page Header ──────────────────────────────────────────── */}
      <PageHeader
        title="Offer Management"
        description="Generate, track, and manage candidate offers"
        icon={FileText}
      >
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button id="generate-offer-btn">
              <Plus className="mr-2 h-4 w-4" />
              Generate Offer
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-[540px]">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-purple-500 to-blue-600 text-white">
                  <FileText className="h-4 w-4" />
                </div>
                Generate New Offer
              </DialogTitle>
              <DialogDescription>
                Create an offer letter for a candidate. The PDF will be generated
                and the email will be sent automatically.
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-5 pt-2">
              {/* Candidate ID */}
              <div className="space-y-2">
                <Label
                  htmlFor="candidate_id"
                  className="flex items-center gap-1.5"
                >
                  <User className="h-3.5 w-3.5 text-muted-foreground" />
                  Candidate ID
                </Label>
                <select
                  id="candidate_id"
                  {...register("candidate_id")}
                  className="flex h-10 w-full rounded-lg bg-surface-container-highest/70 px-3 text-sm text-on-surface outline-none focus:ring-2 focus:ring-secondary/30"
                >
                  <option value="">Select a candidate…</option>
                  {candidateOptions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.first_name} {c.last_name} · {c.email}{c.applied_job ? ` · ${c.applied_job}` : ""}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-on-surface-variant">Tip: finalists can also be sent offers from their candidate profile.</p>
                {errors.candidate_id && (
                  <p className="text-xs text-destructive">
                    {errors.candidate_id.message}
                  </p>
                )}
              </div>

              {/* Designation + Department */}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label
                    htmlFor="designation"
                    className="flex items-center gap-1.5"
                  >
                    <Briefcase className="h-3.5 w-3.5 text-muted-foreground" />
                    Designation
                  </Label>
                  <Input
                    id="designation"
                    placeholder="e.g. Software Engineer"
                    {...register("designation")}
                  />
                  {errors.designation && (
                    <p className="text-xs text-destructive">
                      {errors.designation.message}
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label
                    htmlFor="department"
                    className="flex items-center gap-1.5"
                  >
                    <Building2 className="h-3.5 w-3.5 text-muted-foreground" />
                    Department
                  </Label>
                  <Input
                    id="department"
                    placeholder="e.g. Engineering"
                    {...register("department")}
                  />
                  {errors.department && (
                    <p className="text-xs text-destructive">
                      {errors.department.message}
                    </p>
                  )}
                </div>
              </div>

              {/* Salary */}
              <div className="space-y-2">
                <Label htmlFor="salary" className="flex items-center gap-1.5">
                  <DollarSign className="h-3.5 w-3.5 text-muted-foreground" />
                  Salary (PKR)
                </Label>
                <Input
                  id="salary"
                  type="number"
                  min={1}
                  placeholder="e.g. 150000"
                  {...register("salary")}
                />
                {errors.salary && (
                  <p className="text-xs text-destructive">
                    {errors.salary.message}
                  </p>
                )}
              </div>

              {/* Date fields */}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label
                    htmlFor="joining_date"
                    className="flex items-center gap-1.5"
                  >
                    <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
                    Joining Date
                  </Label>
                  <Input
                    id="joining_date"
                    type="date"
                    {...register("joining_date")}
                  />
                  {errors.joining_date && (
                    <p className="text-xs text-destructive">
                      {errors.joining_date.message}
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label
                    htmlFor="expiry_date"
                    className="flex items-center gap-1.5"
                  >
                    <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
                    Expiry Date
                  </Label>
                  <Input
                    id="expiry_date"
                    type="date"
                    {...register("expiry_date")}
                  />
                  {errors.expiry_date && (
                    <p className="text-xs text-destructive">
                      {errors.expiry_date.message}
                    </p>
                  )}
                </div>
              </div>

              <DialogFooter className="pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setDialogOpen(false);
                    reset();
                  }}
                  disabled={submitting}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting}>
                  {submitting ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Generating...
                    </>
                  ) : (
                    <>
                      <FileText className="mr-2 h-4 w-4" />
                      Generate Offer
                    </>
                  )}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </PageHeader>

      {/* ── Status Summary Cards ─────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
        {[
          {
            label: "Total",
            count: stats.total,
            color: "bg-slate-100 text-slate-700",
          },
          {
            label: "Draft",
            count: stats.draft,
            color: "bg-gray-100 text-gray-600",
          },
          {
            label: "Sent",
            count: stats.sent,
            color: "bg-blue-50 text-blue-700",
          },
          {
            label: "Accepted",
            count: stats.accepted,
            color: "bg-emerald-50 text-emerald-700",
          },
          {
            label: "Rejected",
            count: stats.rejected,
            color: "bg-red-50 text-red-700",
          },
        ].map((stat) => (
          <Card
            key={stat.label}
            className="border-0 shadow-sm card-hover cursor-default"
          >
            <CardContent className="flex items-center gap-3 p-4">
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-xl text-lg font-bold ${stat.color}`}
              >
                {loading ? (
                  <Skeleton className="h-5 w-5 rounded" />
                ) : (
                  stat.count
                )}
              </div>
              <span className="text-sm font-medium text-muted-foreground">
                {stat.label}
              </span>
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
              id="search-offers"
              placeholder="Search by name, email, designation…"
              className="pl-9"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-[160px]" id="status-filter">
              <SelectValue placeholder="Filter by status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="Draft">Draft</SelectItem>
              <SelectItem value="Sent">Sent</SelectItem>
              <SelectItem value="Accepted">Accepted</SelectItem>
              <SelectItem value="Rejected">Rejected</SelectItem>
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            size="sm"
            onClick={loadOffers}
            className="shrink-0"
            id="refresh-offers-btn"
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
              {/* Skeleton table header */}
              <div className="flex items-center gap-4 p-4 border-b bg-muted/30">
                {[...Array(7)].map((_, i) => (
                  <Skeleton key={i} className="h-4 flex-1" />
                ))}
              </div>
              {/* Skeleton rows */}
              {[...Array(5)].map((_, i) => (
                <div
                  key={i}
                  className="flex items-center gap-4 p-4 border-b last:border-0"
                >
                  {[...Array(7)].map((_, j) => (
                    <Skeleton key={j} className="h-4 flex-1" />
                  ))}
                </div>
              ))}
            </div>
          </CardContent>
        ) : filteredOffers.length === 0 ? (
          <EmptyState
            icon={<FileText className="h-8 w-8 text-muted-foreground" />}
            title={
              searchQuery || statusFilter !== "all"
                ? "No matching offers"
                : "No offers yet"
            }
            description={
              searchQuery || statusFilter !== "all"
                ? "Try adjusting your search or filter criteria."
                : "Create your first offer to get started with the hiring pipeline."
            }
            action={
              !searchQuery && statusFilter === "all" ? (
                <Button
                  size="sm"
                  onClick={() => setDialogOpen(true)}
                  id="empty-state-generate-btn"
                >
                  <Plus className="mr-2 h-4 w-4" />
                  Generate Offer
                </Button>
              ) : undefined
            }
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/30 hover:bg-muted/30">
                <TableHead className="font-semibold">Candidate</TableHead>
                <TableHead className="font-semibold">Designation</TableHead>
                <TableHead className="font-semibold">Department</TableHead>
                <TableHead className="font-semibold text-right">
                  Salary
                </TableHead>
                <TableHead className="font-semibold">Joining</TableHead>
                <TableHead className="font-semibold">Expiry</TableHead>
                <TableHead className="font-semibold">Status</TableHead>
                <TableHead className="font-semibold">Email</TableHead>
                <TableHead className="font-semibold text-right">
                  Actions
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredOffers.map((offer) => (
                <TableRow key={offer.id} className="group">
                  {/* Candidate */}
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-purple-100 to-blue-100 text-xs font-bold text-purple-700 shrink-0">
                        {offer.candidate_name
                          ? offer.candidate_name
                              .split(" ")
                              .map((n) => n[0])
                              .join("")
                              .toUpperCase()
                          : "?"}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">
                          {offer.candidate_name || "Unknown Candidate"}
                        </p>
                        {offer.candidate_email && (
                          <p className="text-xs text-muted-foreground truncate">
                            {offer.candidate_email}
                          </p>
                        )}
                      </div>
                    </div>
                  </TableCell>

                  {/* Designation */}
                  <TableCell>
                    <span className="text-sm">{offer.designation || "—"}</span>
                  </TableCell>

                  {/* Department */}
                  <TableCell>
                    <Badge variant="secondary" className="font-normal">
                      {offer.department || "—"}
                    </Badge>
                  </TableCell>

                  {/* Salary */}
                  <TableCell className="text-right">
                    <span className="text-sm font-semibold text-foreground">
                      {formatSalary(offer.salary)}
                    </span>
                  </TableCell>

                  {/* Joining Date */}
                  <TableCell>
                    <span className="text-sm text-muted-foreground">
                      {format(new Date(offer.joining_date), "dd MMM yyyy")}
                    </span>
                  </TableCell>

                  {/* Expiry Date */}
                  <TableCell>
                    <span className="text-sm text-muted-foreground">
                      {format(new Date(offer.expiry_date), "dd MMM yyyy")}
                    </span>
                  </TableCell>

                  {/* Status */}
                  <TableCell>
                    <StatusBadge status={offer.status} />
                  </TableCell>

                  {/* Email delivery status */}
                  <TableCell>
                    <EmailStatusIcon status={offer.email_delivery_status} />
                  </TableCell>

                  {/* Actions */}
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      {/* Download PDF */}
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        title="Download offer PDF"
                        onClick={() => handleDownloadPdf(offer.id)}
                        disabled={downloadingId === offer.id}
                        id={`download-pdf-${offer.id}`}
                      >
                        {downloadingId === offer.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Download className="h-4 w-4" />
                        )}
                      </Button>

                      {/* Resend email (only if email failed or pending) */}
                      {(offer.email_delivery_status === "Failed" ||
                        offer.email_delivery_status === "Pending") && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          title="Resend offer email"
                          onClick={() => handleResendEmail(offer.id)}
                          disabled={resendingId === offer.id}
                          id={`resend-email-${offer.id}`}
                        >
                          {resendingId === offer.id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Mail className="h-4 w-4" />
                          )}
                        </Button>
                      )}

                      {/* Accept / Reject (only if status is Sent) */}
                      {offer.status === "Sent" && (
                        <>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 text-xs text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50"
                            onClick={() =>
                              handleStatusChange(offer.id, "Accepted")
                            }
                            id={`accept-offer-${offer.id}`}
                          >
                            Accept
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 text-xs text-red-500 hover:text-red-600 hover:bg-red-50"
                            onClick={() =>
                              handleStatusChange(offer.id, "Rejected")
                            }
                            id={`reject-offer-${offer.id}`}
                          >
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
      {!loading && filteredOffers.length > 0 && (
        <p className="text-xs text-muted-foreground text-center">
          Showing {filteredOffers.length} of {offers.length} offer
          {offers.length !== 1 ? "s" : ""}
        </p>
      )}
    </div>
  );
}
