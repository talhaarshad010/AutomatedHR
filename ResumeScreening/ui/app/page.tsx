"use client";

import React, { useState, useEffect, useRef } from 'react';
import { useDropzone } from 'react-dropzone';
import { 
  Upload, 
  CheckCircle, 
  AlertCircle, 
  FileText, 
  RefreshCw,
  Users,
  Trophy,
  ChevronDown,
  ChevronUp,
  Trash2
} from 'lucide-react';

import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { extractText, MatchResponse } from '@/lib/api';

export default function Home() {
  const [files, setFiles] = useState<File[]>([]);
  const [jdText, setJdText] = useState<string>('');
  
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [progress, setProgress] = useState<number>(0);
  const [progressMessage, setProgressMessage] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  
  const [results, setResults] = useState<MatchResponse[]>([]);
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);

  // Clean up websocket on unmount
  useEffect(() => {
    return () => {
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, []);

  const onDrop = (acceptedFiles: File[]) => {
    if (acceptedFiles.length > 0) {
      setFiles((prev) => [...prev, ...acceptedFiles]);
      setError(null);
    }
  };

  const removeFile = (index: number) => {
    setFiles(prev => prev.filter((_, i) => i !== index));
  };

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'application/pdf': ['.pdf'],
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx']
    }
  });

  const handleRunBatchMatch = async () => {
    if (files.length === 0) {
      setError('Please upload at least one resume.');
      return;
    }
    if (!jdText.trim()) {
      setError('Please provide a Job Description.');
      return;
    }

    setIsProcessing(true);
    setError(null);
    setResults([]);
    setProgress(0);
    setProgressMessage('Extracting text from files...');

    try {
      // 1. Extract text for all files via REST API (doing this before WS so we don't send raw PDFs over WS)
      const extractedResumes = await Promise.all(
        files.map(async (file, idx) => {
          setProgress(Math.floor((idx / files.length) * 5));
          const response = await extractText(file);
          return {
            id: `cand_${idx}_${Date.now()}`,
            filename: file.name,
            text: response.text
          };
        })
      );

      // 2. Connect to WebSocket for batch processing
      const wsUrl = process.env.NEXT_PUBLIC_WS_URL || 'ws://localhost:8000/ws/batch_match';
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        // Send payload
        ws.send(JSON.stringify({
          jd_text: jdText,
          resumes: extractedResumes
        }));
      };

      ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        
        if (data.type === 'progress') {
          setProgress(data.progress);
          setProgressMessage(data.message);
        } else if (data.type === 'result_update') {
          setResults((prev) => {
            const newResults = [...prev, data.result];
            // Sort by final score descending
            return newResults.sort((a, b) => b.final_score - a.final_score);
          });
        } else if (data.type === 'result_error') {
          console.error(`Error processing ${data.filename}: ${data.message}`);
          // Could optionally show inline error in UI
        } else if (data.type === 'complete') {
          setProgress(100);
          setProgressMessage(data.message);
          setTimeout(() => setIsProcessing(false), 1000);
          ws.close();
        } else if (data.type === 'error') {
          setError(data.message);
          setIsProcessing(false);
          ws.close();
        }
      };

      ws.onerror = (e) => {
        console.error('WebSocket Error:', e);
        setError('WebSocket connection error.');
        setIsProcessing(false);
      };

      ws.onclose = () => {
        if (isProcessing && progress < 100) {
          // Connection closed prematurely
          setIsProcessing(false);
        }
      };

    } catch (err: any) {
      console.error(err);
      setError(err?.response?.data?.detail || err.message || 'An error occurred during extraction.');
      setIsProcessing(false);
    }
  };

  const toggleRow = (id: string) => {
    setExpandedRowId(expandedRowId === id ? null : id);
  };

  return (
    <main className="min-h-screen p-8 max-w-[1400px] mx-auto space-y-8 animate-fadeIn text-gray-900 bg-gray-50/50">
      <div className="text-center space-y-4 mb-12 pt-8">
        <h1 className="text-6xl font-extrabold tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-700 drop-shadow-sm">
          Recruito AI
        </h1>
        <p className="text-xl text-gray-600 max-w-2xl mx-auto font-medium">
          Enterprise Bulk Resume Screening & Ranking
        </p>
      </div>

      <div className="grid xl:grid-cols-[1fr_2fr] gap-8">
        
        {/* LEFT COLUMN: Input Forms */}
        <div className="space-y-6">
          <Card className="glass-card overflow-hidden relative shadow-xl shadow-teal-900/5 border-teal-100">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-emerald-400 to-teal-500" />
            <CardHeader className="bg-white/40">
              <CardTitle className="flex items-center gap-2 text-teal-800">
                <Users className="w-6 h-6 text-emerald-500" />
                1. Upload Candidates
              </CardTitle>
              <CardDescription>Upload multiple candidate CVs (PDF/DOCX)</CardDescription>
            </CardHeader>
            <CardContent className="pt-6">
              <div 
                {...getRootProps()} 
                className={`
                  border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all duration-300
                  ${isDragActive ? 'border-teal-500 bg-teal-50/50' : 'border-gray-300 hover:border-teal-400 hover:bg-teal-50/30 bg-white/50'}
                `}
              >
                <input {...getInputProps()} />
                <Upload className={`w-10 h-10 mx-auto mb-4 ${isDragActive ? 'text-teal-500' : 'text-gray-400'}`} />
                <div className="space-y-1">
                  <p className="text-gray-700 font-medium">Drag & drop resumes here</p>
                  <p className="text-sm text-gray-400">or click to browse</p>
                </div>
              </div>

              {files.length > 0 && (
                <div className="mt-6 space-y-2 max-h-[200px] overflow-y-auto pr-2 custom-scrollbar">
                  <p className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-3">
                    {files.length} File{files.length > 1 ? 's' : ''} Ready
                  </p>
                  {files.map((file, idx) => (
                    <div key={idx} className="flex items-center justify-between p-3 rounded-lg bg-white shadow-sm border border-gray-100 group">
                      <div className="flex items-center gap-3 overflow-hidden">
                        <FileText className="w-4 h-4 text-teal-500 shrink-0" />
                        <span className="text-sm font-medium text-gray-700 truncate">{file.name}</span>
                      </div>
                      <button 
                        onClick={() => removeFile(idx)}
                        className="text-gray-400 hover:text-red-500 transition-colors p-1"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="glass-card overflow-hidden relative shadow-xl shadow-cyan-900/5 border-cyan-100">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-teal-400 to-cyan-500" />
            <CardHeader className="bg-white/40">
              <CardTitle className="flex items-center gap-2 text-cyan-800">
                <FileText className="w-6 h-6 text-teal-500" />
                2. Job Description
              </CardTitle>
              <CardDescription>Paste the target Job Description</CardDescription>
            </CardHeader>
            <CardContent className="pt-6">
              <textarea 
                className="w-full h-64 p-5 bg-white/70 border border-cyan-100 rounded-xl resize-none font-mono text-sm focus:ring-2 focus:ring-cyan-500 focus:border-transparent transition-all shadow-inner"
                placeholder="Paste Job Description here..."
                value={jdText}
                onChange={(e) => setJdText(e.target.value)}
              />
            </CardContent>
          </Card>

          <Button 
            className="w-full h-16 text-lg font-bold shadow-xl shadow-teal-900/20 group relative overflow-hidden bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 border-0 text-white rounded-xl transition-all hover:scale-[1.02]"
            onClick={handleRunBatchMatch}
            disabled={isProcessing || files.length === 0 || !jdText}
          >
            <div className="absolute inset-0 bg-white/20 translate-y-full group-hover:translate-y-0 transition-transform duration-300 ease-out" />
            {isProcessing ? (
              <span className="flex items-center gap-3 relative z-10">
                <RefreshCw className="w-6 h-6 animate-spin" />
                Processing Batch...
              </span>
            ) : (
              <span className="flex items-center gap-3 relative z-10">
                <SparklesIcon className="w-6 h-6" />
                Run Smart Screening
              </span>
            )}
          </Button>

          {error && (
            <div className="p-5 rounded-xl bg-red-50 border border-red-200 text-red-700 flex items-start gap-3 shadow-sm animate-slideDown">
              <AlertCircle className="w-6 h-6 shrink-0 mt-0.5" />
              <p className="text-sm font-medium">{error}</p>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Results Leaderboard */}
        <div className="space-y-6">
          {/* Progress Bar Overlay */}
          {isProcessing && (
            <Card className="glass-card-solid overflow-hidden border-2 border-teal-200 shadow-2xl shadow-teal-900/10 animate-slideDown">
              <CardContent className="p-8">
                <div className="flex justify-between items-end mb-4">
                  <div className="space-y-1">
                    <h3 className="font-bold text-teal-900 text-lg">Batch Processing</h3>
                    <p className="text-sm text-teal-700 font-medium">{progressMessage}</p>
                  </div>
                  <span className="text-4xl font-black text-transparent bg-clip-text bg-gradient-to-r from-emerald-600 to-teal-600">
                    {progress}%
                  </span>
                </div>
                <div className="w-full bg-teal-100 rounded-full h-4 overflow-hidden shadow-inner">
                  <div 
                    className="bg-gradient-to-r from-emerald-400 to-teal-500 h-full rounded-full transition-all duration-500 ease-out relative"
                    style={{ width: `${progress}%` }}
                  >
                    <div className="absolute inset-0 bg-white/30 w-full h-full animate-[shimmer_2s_infinite] -skew-x-12" style={{backgroundImage: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.4), transparent)'}} />
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Leaderboard Table */}
          {results.length > 0 && (
            <Card className="glass-card shadow-xl shadow-cyan-900/10 border-0 bg-white/60">
              <CardHeader className="bg-gradient-to-r from-gray-900 to-gray-800 text-white rounded-t-xl py-6">
                <CardTitle className="flex items-center gap-3 text-2xl">
                  <Trophy className="w-7 h-7 text-yellow-400" />
                  Candidate Leaderboard
                </CardTitle>
                <CardDescription className="text-gray-300">
                  Ranked out of {files.length} processed resumes
                </CardDescription>
              </CardHeader>
              
              <div className="flex flex-col gap-3 p-6">
                {results.map((result, idx) => {
                  const isExpanded = expandedRowId === result.id;
                  const isTopMatch = idx === 0 && result.final_score > 70;
                  
                  return (
                    <div 
                      key={result.id || idx} 
                      className={`
                        rounded-xl border transition-all duration-300 overflow-hidden bg-white shadow-sm hover:shadow-md
                        ${isTopMatch ? 'border-yellow-400/50 ring-1 ring-yellow-400/30' : 'border-gray-200'}
                      `}
                    >
                      {/* Row Header (Clickable) */}
                      <div 
                        onClick={() => toggleRow(result.id || String(idx))}
                        className={`
                          flex items-center p-5 cursor-pointer select-none transition-colors
                          ${isExpanded ? 'bg-gray-50' : 'hover:bg-gray-50/50'}
                        `}
                      >
                        {/* Rank Badge */}
                        <div className={`
                          w-12 h-12 rounded-full flex items-center justify-center font-black text-xl shrink-0 shadow-inner
                          ${idx === 0 ? 'bg-gradient-to-br from-yellow-300 to-yellow-500 text-yellow-900' : 
                            idx === 1 ? 'bg-gradient-to-br from-gray-200 to-gray-400 text-gray-800' : 
                            idx === 2 ? 'bg-gradient-to-br from-amber-600 to-amber-700 text-amber-100' : 
                            'bg-gray-100 text-gray-500 border border-gray-200'}
                        `}>
                          #{idx + 1}
                        </div>
                        
                        {/* Candidate Info */}
                        <div className="ml-5 flex-1 min-w-0">
                          <h3 className="font-bold text-lg text-gray-900 truncate">
                            {result.filename}
                          </h3>
                          <div className="flex items-center gap-3 mt-1">
                            {result.knockout?.failed ? (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 bg-red-100 px-2 py-0.5 rounded-full">
                                <AlertCircle className="w-3 h-3" /> Knockout Failed
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                                <CheckCircle className="w-3 h-3" /> Qualified
                              </span>
                            )}
                            <span className="text-sm text-gray-500 truncate">{result.explanation}</span>
                          </div>
                        </div>
                        
                        {/* Score */}
                        <div className="flex flex-col items-end justify-center ml-4 shrink-0">
                          <div className="text-3xl font-black text-transparent bg-clip-text bg-gradient-to-r from-gray-900 to-gray-600">
                            {result.final_score.toFixed(1)}<span className="text-lg text-gray-400">%</span>
                          </div>
                          {isExpanded ? (
                            <ChevronUp className="w-5 h-5 text-gray-400 mt-1" />
                          ) : (
                            <ChevronDown className="w-5 h-5 text-gray-400 mt-1" />
                          )}
                        </div>
                      </div>
                      
                      {/* Expanded Content */}
                      {isExpanded && (
                        <div className="border-t border-gray-100 p-6 bg-gray-50/50 animate-slideDown">
                          <div className="grid md:grid-cols-2 gap-8">
                            
                            {/* Score Breakdown */}
                            <div className="space-y-5">
                              <h4 className="font-bold text-gray-900 text-sm uppercase tracking-wider mb-2">Detailed Breakdown</h4>
                              <BreakdownRow label="Skills Match" score={result.breakdown?.skills?.score || 0} color="blue" />
                              <BreakdownRow label="Experience Context" score={result.breakdown?.experience_context?.score || 0} color="indigo" />
                              <BreakdownRow label="Years of Experience" score={result.breakdown?.years_experience?.score || 0} color="purple" />
                              <BreakdownRow label="Education" score={result.breakdown?.education?.score || 0} color="teal" />
                            </div>
                            
                            {/* JSON Profile */}
                            <div>
                              <h4 className="font-bold text-gray-900 text-sm uppercase tracking-wider mb-4">Extracted AI Profile</h4>
                              <div className="bg-gray-900 rounded-xl overflow-hidden shadow-inner border border-gray-800 relative">
                                <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-gray-700 to-gray-600" />
                                <pre className="p-4 text-xs text-emerald-400 font-mono overflow-y-auto max-h-[250px] custom-scrollbar">
                                  {JSON.stringify(result.candidate_profile, null, 2)}
                                </pre>
                              </div>
                            </div>

                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </Card>
          )}

          {!isProcessing && results.length === 0 && (
            <div className="h-full flex flex-col items-center justify-center text-gray-400 min-h-[500px] glass-card border-2 border-dashed border-gray-200 bg-white/30 rounded-2xl">
              <Trophy className="w-20 h-20 mb-6 text-gray-200" />
              <h3 className="text-2xl font-bold text-gray-800 mb-2">No Candidates Yet</h3>
              <p className="text-gray-500 max-w-sm text-center">
                Upload a batch of resumes and a job description to generate your ranked leaderboard.
              </p>
            </div>
          )}
        </div>

      </div>
    </main>
  );
}

function SparklesIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg {...props} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" />
      <path d="M5 3v4" /><path d="M19 17v4" /><path d="M3 5h4" /><path d="M17 19h4" />
    </svg>
  );
}

function BreakdownRow({ label, score, color = 'indigo' }: { label: string; score: number, color?: string }) {
  // Simple color mapping for Tailwind
  const bgColors: Record<string, string> = {
    blue: 'bg-blue-500',
    indigo: 'bg-indigo-500',
    purple: 'bg-purple-500',
    teal: 'bg-teal-500',
  };
  
  const selectedColor = bgColors[color] || bgColors.indigo;

  return (
    <div>
      <div className="flex justify-between text-sm font-bold mb-1.5">
        <span className="text-gray-700">{label}</span>
        <span className="text-gray-900">{score.toFixed(1)}%</span>
      </div>
      <div className="w-full bg-gray-100 rounded-full h-2.5 shadow-inner overflow-hidden border border-gray-200/50">
        <div 
          className={`${selectedColor} h-full rounded-full transition-all duration-1000 ease-out relative`} 
          style={{ width: `${score}%` }}
        >
          <div className="absolute inset-0 bg-white/20 w-full h-full" style={{backgroundImage: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.3), transparent)'}} />
        </div>
      </div>
    </div>
  );
}
