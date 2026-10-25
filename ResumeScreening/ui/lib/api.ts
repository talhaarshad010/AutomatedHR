import axios from 'axios';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

export const api = axios.create({
  baseURL: API_BASE_URL,
});

export interface ExtractTextResponse {
  text: string;
}

export interface MatchResponse {
  id?: string;
  filename?: string;
  final_score: number;
  explanation: string;
  knockout: {
    failed: boolean;
    reason: string | null;
  };
  breakdown: {
    skills?: {
      score: number;
      matched: string[];
      missing: string[];
    };
    experience_context?: {
      score: number;
    };
    years_experience?: {
      score: number;
    };
    education?: {
      score: number;
    };
  };
  candidate_profile: any;
  job_description: any;
}

export async function extractText(
  file: File,
  onUploadProgress?: (progressEvent: any) => void
): Promise<ExtractTextResponse> {
  const formData = new FormData();
  formData.append('file', file);

  const response = await api.post<ExtractTextResponse>('/extract_text', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
    onUploadProgress: (progressEvent) => {
      if (onUploadProgress && progressEvent.total) {
        onUploadProgress(progressEvent);
      }
    },
  });
  return response.data;
}

export async function computeMatch(resumeText: string, jdText: string): Promise<MatchResponse> {
  const response = await api.post<MatchResponse>('/match', {
    resume_text: resumeText,
    jd_text: jdText,
  });
  return response.data;
}
