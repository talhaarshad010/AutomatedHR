"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useDropzone } from "react-dropzone";
import { toast } from "sonner";
import {
  FileText,
  Upload,
  Download,
  CheckCircle2,
  XCircle,
  Clock,
  AlertCircle,
  FileIcon,
  ShieldCheck,
  Loader2,
} from "lucide-react";

import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DocumentViewer } from "@/components/ui/document-viewer";

import {
  fetchPreBoardingStatus,
  uploadPreBoardingDocument,
  type Offer,
  type DocumentVerification,
} from "@/lib/api/endpoints";
import { useAuth } from "@/lib/auth";

export default function CandidateOnboardingPage() {
  const { me } = useAuth();
  const candidateId = me?.candidate_id ?? null;
  const [loading, setLoading] = useState(true);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [offerPdfUrl, setOfferPdfUrl] = useState<string | null>(null);
  const [documents, setDocuments] = useState<DocumentVerification[]>([]);
  
  const [uploadType, setUploadType] = useState<"CNIC" | "Degree" | "Resume" | "Other">("CNIC");
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isUploading, setIsUploading] = useState(false);

  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerDoc, setViewerDoc] = useState<DocumentVerification | null>(null);

  const loadStatus = useCallback(async () => {
    if (!candidateId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await fetchPreBoardingStatus(candidateId);
      setOffer(data.offer);
      setOfferPdfUrl(data.offer_pdf_url);
      setDocuments(data.documents);
    } catch {
      // API error or not available
    } finally {
      setLoading(false);
    }
  }, [candidateId]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const onDrop = useCallback(
    async (acceptedFiles: File[]) => {
      const file = acceptedFiles[0];
      if (!file) return;

      setIsUploading(true);
      setUploadProgress(10);
      
      // Simulate progress for UI feedback
      const progressInterval = setInterval(() => {
        setUploadProgress((p) => Math.min(p + 15, 90));
      }, 300);

      try {
        if (!candidateId) throw new Error("No candidate profile linked to this account.");
        await uploadPreBoardingDocument(candidateId, uploadType, file);
        clearInterval(progressInterval);
        setUploadProgress(100);
        
        toast.success(`${uploadType} uploaded successfully`, {
          description: "HR will verify your document shortly.",
        });
        
        setTimeout(() => {
          setIsUploading(false);
          setUploadProgress(0);
          loadStatus();
        }, 800);
        
      } catch {
        clearInterval(progressInterval);
        setIsUploading(false);
        setUploadProgress(0);
        toast.error(`Failed to upload ${uploadType}`, {
          description: "Please try again later.",
        });
      }
    },
    [uploadType, loadStatus, candidateId]
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      "application/pdf": [".pdf"],
      "image/*": [".png", ".jpg", ".jpeg"],
    },
    maxSize: 5 * 1024 * 1024, // 5MB
    multiple: false,
    disabled: isUploading,
  });

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "Verified":
        return <CheckCircle2 className="h-5 w-5 text-emerald-500" />;
      case "Rejected":
        return <XCircle className="h-5 w-5 text-red-500" />;
      case "Pending":
      default:
        return <Clock className="h-5 w-5 text-amber-500" />;
    }
  };

  const getDocTypeIcon = (type: string) => {
    switch (type) {
      case "CNIC":
        return <ShieldCheck className="h-5 w-5 text-blue-500" />;
      case "Degree":
        return <FileText className="h-5 w-5 text-purple-500" />;
      default:
        return <FileIcon className="h-5 w-5 text-gray-500" />;
    }
  };

  return (
    <div className="space-y-6 animate-fade-in max-w-5xl mx-auto">
      <PageHeader
        title="Pre-Boarding Portal"
        description="Welcome! Please review your offer and upload the required documents to complete your pre-boarding."
        icon={Upload}
      />

      {loading ? (
        <div className="grid md:grid-cols-2 gap-6">
          <Skeleton className="h-[200px] rounded-xl" />
          <Skeleton className="h-[200px] rounded-xl" />
          <Skeleton className="h-[300px] md:col-span-2 rounded-xl" />
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-6">
          {/* ── Offer Letter Card ────────────────────────────────────── */}
          <Card className="shadow-sm border-0 bg-gradient-to-br from-white to-blue-50/50">
            <CardHeader>
              <div className="flex items-start justify-between">
                <div>
                  <CardTitle className="text-xl">Your Offer Letter</CardTitle>
                  <CardDescription>
                    Review and download your official offer
                  </CardDescription>
                </div>
                {offer && (
                  <StatusBadge status={offer.status} />
                )}
              </div>
            </CardHeader>
            <CardContent>
              {offer ? (
                <div className="space-y-4">
                  <div className="bg-white p-4 rounded-lg border shadow-sm">
                    <p className="font-semibold text-lg">{offer.designation}</p>
                    <p className="text-muted-foreground text-sm">{offer.department} Department</p>
                    
                    <div className="mt-4 grid grid-cols-2 gap-4 text-sm">
                      <div>
                        <p className="text-muted-foreground">Joining Date</p>
                        <p className="font-medium">{new Date(offer.joining_date).toLocaleDateString()}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Salary</p>
                        <p className="font-medium">PKR {offer.salary.toLocaleString()}</p>
                      </div>
                    </div>
                  </div>

                  <div className="flex gap-3">
                    <Button 
                      className="w-full" 
                      variant="default"
                      onClick={() => offerPdfUrl && window.open(offerPdfUrl, "_blank")}
                      disabled={!offerPdfUrl}
                    >
                      <Download className="mr-2 h-4 w-4" />
                      Download PDF
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center p-6 text-center border-2 border-dashed rounded-lg bg-white/50">
                  <AlertCircle className="h-8 w-8 text-muted-foreground mb-2" />
                  <p className="font-medium">No active offer found</p>
                  <p className="text-sm text-muted-foreground">Contact HR if you believe this is a mistake.</p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* ── Upload Documents Card ────────────────────────────────── */}
          <Card className="shadow-sm border-0">
            <CardHeader>
              <CardTitle className="text-xl">Upload Documents</CardTitle>
              <CardDescription>
                Submit required files (PDF, JPG, PNG) max 5MB
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-3 mb-2">
                <span className="text-sm font-medium">Document Type:</span>
                <Select
                  value={uploadType}
                  onValueChange={(val: any) => setUploadType(val)}
                  disabled={isUploading}
                >
                  <SelectTrigger className="w-[180px]">
                    <SelectValue placeholder="Select type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CNIC">CNIC</SelectItem>
                    <SelectItem value="Degree">Degree</SelectItem>
                    <SelectItem value="Resume">Resume</SelectItem>
                    <SelectItem value="Other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div
                {...getRootProps()}
                className={`relative border-2 border-dashed rounded-xl p-8 text-center transition-all duration-200 flex flex-col items-center justify-center min-h-[200px] cursor-pointer
                  ${isDragActive ? "border-primary bg-primary/5" : "border-muted-foreground/25 hover:border-primary/50 hover:bg-muted/50"}
                  ${isUploading ? "opacity-50 pointer-events-none" : ""}
                `}
              >
                <input {...getInputProps()} />
                
                {isUploading ? (
                  <div className="flex flex-col items-center gap-4 w-full max-w-[200px]">
                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                    <p className="text-sm font-medium">Uploading {uploadType}...</p>
                    {/* Simple Progress Bar */}
                    <div className="w-full bg-secondary h-2 rounded-full overflow-hidden">
                      <div 
                        className="bg-primary h-full transition-all duration-300 ease-out" 
                        style={{ width: `${uploadProgress}%` }} 
                      />
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center mb-4">
                      <Upload className="h-6 w-6 text-primary" />
                    </div>
                    <p className="font-semibold mb-1">
                      {isDragActive ? "Drop the file here" : "Click or drag file to upload"}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Uploading {uploadType}
                    </p>
                  </>
                )}
              </div>
            </CardContent>
          </Card>

          {/* ── Uploaded Documents List ──────────────────────────────── */}
          <Card className="shadow-sm border-0 md:col-span-2">
            <CardHeader>
              <CardTitle className="text-xl">Your Submitted Documents</CardTitle>
              <CardDescription>
                Track the verification status of your uploads
              </CardDescription>
            </CardHeader>
            <CardContent>
              {documents.length === 0 ? (
                <div className="text-center py-8">
                  <FileIcon className="h-10 w-10 text-muted-foreground/30 mx-auto mb-3" />
                  <p className="text-muted-foreground">You haven&apos;t uploaded any documents yet.</p>
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {documents.map((doc) => (
                    <div 
                      key={doc.id} 
                      className="flex flex-col p-4 rounded-xl border bg-card hover:shadow-md transition-shadow cursor-pointer"
                      onClick={() => {
                        setViewerDoc(doc);
                        setViewerOpen(true);
                      }}
                    >
                      <div className="flex items-start justify-between mb-3">
                        <div className="flex items-center gap-2">
                          <div className="p-2 bg-muted rounded-lg">
                            {getDocTypeIcon(doc.document_type)}
                          </div>
                          <div>
                            <p className="font-medium text-sm">{doc.document_type}</p>
                            <p className="text-xs text-muted-foreground">
                              {new Date(doc.created_at).toLocaleDateString()}
                            </p>
                          </div>
                        </div>
                        {getStatusIcon(doc.verification_status)}
                      </div>
                      
                      <div className="mt-auto pt-3 border-t flex items-center justify-between text-xs">
                        <StatusBadge status={doc.verification_status} />
                        {doc.hr_remarks && (
                          <span className="text-muted-foreground italic truncate max-w-[120px]" title={doc.hr_remarks}>
                            Note from HR
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Document Viewer Modal */}
      {viewerDoc && (
        <DocumentViewer
          url={viewerDoc.file_url}
          title={viewerDoc.document_type}
          open={viewerOpen}
          onOpenChange={setViewerOpen}
          footer={
            <div className="flex items-center gap-2 text-sm">
              <StatusBadge status={viewerDoc.verification_status} />
              {viewerDoc.hr_remarks && (
                <span className="text-muted-foreground">
                  — HR Note: {viewerDoc.hr_remarks}
                </span>
              )}
            </div>
          }
        />
      )}
    </div>
  );
}
