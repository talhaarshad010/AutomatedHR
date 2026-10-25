"use client";

import React, { useEffect, useState, useCallback } from "react";
import { format } from "date-fns";
import { FileText, Download, Loader2, Eye, Paperclip, CreditCard, GraduationCap } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { DocumentViewer } from "@/components/ui/document-viewer";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchDocuments, type DocumentVerification } from "@/lib/api/endpoints";

function getDocTypeIcon(type: string) {
  switch (type) {
    case "CNIC":
      return <CreditCard className="h-5 w-5 text-blue-500" />;
    case "Degree":
      return <GraduationCap className="h-5 w-5 text-purple-500" />;
    case "Resume":
      return <FileText className="h-5 w-5 text-teal-500" />;
    default:
      return <Paperclip className="h-5 w-5 text-gray-400" />;
  }
}

export function DocumentsTab({ candidateId }: { candidateId: string }) {
  const [documents, setDocuments] = useState<DocumentVerification[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerDoc, setViewerDoc] = useState<DocumentVerification | null>(null);

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchDocuments(candidateId);
      setDocuments(data);
    } catch {
      // handled
    } finally {
      setLoading(false);
    }
  }, [candidateId]);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  if (loading) {
    return (
      <div className="grid gap-4 md:grid-cols-2">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[120px] rounded-xl" />
        ))}
      </div>
    );
  }

  if (documents.length === 0) {
    return (
      <EmptyState
        icon={<FileText className="h-8 w-8 text-muted-foreground" />}
        title="No documents found"
        description="This employee hasn't uploaded any documents yet."
      />
    );
  }

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="grid gap-4 md:grid-cols-2">
        {documents.map((doc) => (
          <Card key={doc.id} className="border border-border/50 shadow-sm hover:shadow-md transition-shadow">
            <CardContent className="p-4 flex flex-col gap-3">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-lg bg-muted flex items-center justify-center shrink-0">
                    {getDocTypeIcon(doc.document_type)}
                  </div>
                  <div>
                    <h4 className="font-semibold">{doc.document_type}</h4>
                    <p className="text-xs text-muted-foreground">
                      Uploaded {format(new Date(doc.created_at), "MMM d, yyyy")}
                    </p>
                  </div>
                </div>
                <StatusBadge status={doc.verification_status} />
              </div>
              
              <div className="flex items-center justify-between mt-2 pt-3 border-t">
                <div className="text-xs text-muted-foreground max-w-[200px] truncate">
                  {doc.hr_remarks && `Note: ${doc.hr_remarks}`}
                </div>
                <div className="flex gap-2">
                  <Button 
                    variant="outline" 
                    size="sm" 
                    className="h-8 text-xs"
                    onClick={() => {
                      setViewerDoc(doc);
                      setViewerOpen(true);
                    }}
                  >
                    <Eye className="h-3.5 w-3.5 mr-1.5" />
                    Preview
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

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
