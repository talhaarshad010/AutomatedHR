import { Icon } from "@/components/icon";

const STAGES = [
  {
    icon: "person_add", title: "Candidate Ingestion", tag: "Input Node",
    body: "Registration and applications upload PDF, DOCX or image resumes. PyMuPDF / pdfplumber / python-docx extract text, with easyocr for scans.",
    chips: [".pdf", ".docx", "OCR"],
  },
  {
    icon: "bolt", title: "The 'Scorer' Engine", tag: "Inference Engine",
    body: "Presidio masks names and locations, spaCy + ESCO extract skills, Sentence-BERT (ONNX) computes cosine similarity, and weighted components produce an explainable match score.",
    chips: ["Bias masking", "ESCO taxonomy", "Sentence-BERT", "Knockout filters"],
  },
  {
    icon: "account_tree", title: "Interview State Machine", tag: "Workflow",
    body: "HR (culture fit) → Technical (skill depth) → CEO (vision). Each round unlocks only when the previous one clears the promotion threshold.",
    chips: ["Round 1: HR", "Round 2: Technical", "Round 3: CEO"],
  },
  {
    icon: "mic", title: "Transcript Analyzer", tag: "Gemini",
    body: "Transcripts are scored on a strict rubric with evidence quotes, sentiment, correctness and keyword coverage. Combined score = 40% resume + 60% interviews (configurable).",
    chips: ["Behavioral rubric", "Technical rubric", "Keyword extraction"],
  },
  {
    icon: "rocket_launch", title: "Post-Hiring", tag: "HR Operations",
    body: "Finalists receive a generated PDF offer. Acceptance starts pre-boarding (document verification), onboarding tasks, then the employee record with probation, attendance, leave and performance.",
    chips: ["Offers", "Documents", "Onboarding", "Probation", "Attendance"],
  },
];

const TABLES = [
  ["profile / candidate", "Identity, CNIC, resume text, parsed skills"],
  ["job_posting", "Requirements, skills, custom questions, cached parsed JD"],
  ["application", "Status enum, match / interview / combined scores, breakdown"],
  ["interview_round", "Round type, schedule, transcript, AI evaluation, pass flag"],
  ["score_override", "Human corrections feeding active-learning retraining"],
  ["system_settings", "Weights, 40/60 split, promotion threshold, auto-email"],
  ["offer → employee", "Post-hiring chain: documents, onboarding, probation, leave"],
];

export default function ArchitecturePage() {
  return (
    <div className="space-y-10">
      <header>
        <p className="meta-label text-secondary">Cognitive Architect</p>
        <h1 className="font-headline text-4xl font-extrabold tracking-tight text-primary">System Architecture</h1>
        <p className="mt-2 max-w-2xl text-on-surface-variant">From vector embeddings to the multi-stage interview engine and post-hiring operations — one FastAPI backend, one Supabase database, one Next.js workspace.</p>
      </header>
      <div className="grid gap-8 xl:grid-cols-[1fr_380px]">
        <ol className="space-y-4">
          {STAGES.map((s, i) => (
            <li key={s.title} className="relative rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
              <div className="flex gap-4">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-cta-gradient text-white"><Icon name={s.icon} /></span>
                <div>
                  <p className="meta-label text-secondary">{String(i + 1).padStart(2, "0")} · {s.tag}</p>
                  <h2 className="font-headline text-xl font-bold text-primary">{s.title}</h2>
                  <p className="mt-2 text-sm leading-relaxed text-on-surface-variant">{s.body}</p>
                  <div className="mt-3 flex flex-wrap gap-1.5">{s.chips.map((c) => <span key={c} className="rounded-md bg-tertiary-fixed px-2 py-1 text-[11px] font-bold text-on-tertiary-fixed-variant">{c}</span>)}</div>
                </div>
              </div>
            </li>
          ))}
        </ol>
        <aside className="rounded-xl bg-inverse-surface p-6 text-inverse-on-surface shadow-ambient xl:self-start">
          <p className="meta-label mb-4 flex items-center gap-2 text-inverse-primary"><Icon name="database" className="text-[16px]" /> Persistence Layer</p>
          <ul className="space-y-4 font-mono text-xs">
            {TABLES.map(([t, d]) => (
              <li key={t}><p className="font-bold text-tertiary-fixed-dim">TABLE: {t}</p><p className="text-outline-variant">{d}</p></li>
            ))}
          </ul>
        </aside>
      </div>
    </div>
  );
}
