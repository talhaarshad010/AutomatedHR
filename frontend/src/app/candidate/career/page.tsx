"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { SkillChips } from "@/components/ats/skill-chips";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { careerChat, careerRewrite, careerSkillGaps, listJobs, type Job, type RewriteResult, type SkillGapResult } from "@/lib/api/ats";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

type Msg = { role: "user" | "assistant"; content: string };

export default function CareerCoachPage() {
  const { me } = useAuth();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [title, setTitle] = useState(me?.profile?.headline || "Software Engineer");
  const [rewrite, setRewrite] = useState<RewriteResult | null>(null);
  const [gapJob, setGapJob] = useState<string>("");
  const [gaps, setGaps] = useState<SkillGapResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const [messages, setMessages] = useState<Msg[]>([{ role: "assistant", content: "Hi! I've read your resume. Ask me about interview prep, how to position your experience, or which skills to learn next." }]);
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => { listJobs().then(setJobs).catch(() => setJobs([])); }, []);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  const hasResume = !!me?.profile?.resume_filename;

  const run = async <T,>(key: string, fn: () => Promise<T>, onDone: (v: T) => void) => {
    setBusy(key);
    try {
      onDone(await fn());
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text) return;
    const history = messages.slice(1);
    setMessages((m) => [...m, { role: "user", content: text }]);
    setInput("");
    await run("chat", () => careerChat(text, history), (reply) => setMessages((m) => [...m, { role: "assistant", content: reply }]));
  };

  return (
    <div className="space-y-8">
      <PageHeader title="Career Coach" description="AI guidance grounded in your resume — rewrite bullets, close skill gaps and prepare for interviews." />
      {!hasResume && <p className="rounded-xl bg-warning-light p-4 text-sm text-warning">Upload a resume on your profile to use the coach.</p>}

      <Tabs defaultValue="rewrite">
        <TabsList>
          <TabsTrigger value="rewrite">Bullet Rewrite</TabsTrigger>
          <TabsTrigger value="gaps">Skill Gaps</TabsTrigger>
          <TabsTrigger value="chat">Coach Chat</TabsTrigger>
        </TabsList>

        <TabsContent value="rewrite" className="space-y-6 pt-4">
          <div className="flex flex-col gap-3 rounded-xl bg-surface-container-lowest p-6 shadow-ambient sm:flex-row sm:items-end">
            <Field label="Target role" htmlFor="title" className="flex-1"><Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
            <Button variant="ai" disabled={!hasResume || busy === "rewrite" || title.trim().length < 2} onClick={() => run("rewrite", () => careerRewrite(title.trim()), setRewrite)}>
              <Icon name="auto_awesome" className="text-[18px]" /> {busy === "rewrite" ? "Rewriting…" : "Rewrite My Bullets"}
            </Button>
          </div>
          {rewrite && (
            <div className="space-y-4">
              {rewrite.bullets.map((b, i) => (
                <div key={i} className="grid gap-4 rounded-xl bg-surface-container-lowest p-5 shadow-ambient md:grid-cols-2">
                  <div><p className="meta-label mb-1">Original</p><p className="text-sm text-on-surface-variant">{b.original}</p></div>
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <p className="meta-label text-secondary">Improved</p>
                      <button onClick={() => { navigator.clipboard.writeText(b.improved); setCopied(i); setTimeout(() => setCopied(null), 1500); }} className="text-xs font-bold text-secondary">
                        <Icon name={copied === i ? "check" : "content_copy"} className="text-[14px]" /> {copied === i ? "Copied" : "Copy"}
                      </button>
                    </div>
                    <p className="text-sm font-medium text-on-surface">{b.improved}</p>
                    <p className="mt-2 text-xs text-on-surface-variant">{b.rationale}</p>
                  </div>
                </div>
              ))}
              <p className="rounded-xl bg-secondary-fixed/50 p-4 text-sm text-on-secondary-fixed"><b>Tip:</b> {rewrite.summary_tip}</p>
            </div>
          )}
        </TabsContent>

        <TabsContent value="gaps" className="space-y-6 pt-4">
          <div className="flex flex-col gap-3 rounded-xl bg-surface-container-lowest p-6 shadow-ambient sm:flex-row sm:items-end">
            <Field label="Compare against a job" className="flex-1">
              <Select value={gapJob} onValueChange={setGapJob}>
                <SelectTrigger><SelectValue placeholder="Choose an open role" /></SelectTrigger>
                <SelectContent>{jobs.map((j) => <SelectItem key={j.id} value={j.id}>{j.title} · {j.req_code}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Button variant="ai" disabled={!hasResume || !gapJob || busy === "gaps"} onClick={() => run("gaps", () => careerSkillGaps({ job_id: gapJob }), setGaps)}>
              <Icon name="radar" className="text-[18px]" /> {busy === "gaps" ? "Analyzing…" : "Analyze Gaps"}
            </Button>
          </div>
          {gaps && (
            <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
              <div className="space-y-4 rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
                <p className="meta-label">Skill match for {gaps.target_title}</p>
                <p className="font-headline text-5xl font-extrabold text-primary">{Math.round(gaps.match_percentage)}%</p>
                <p className="meta-label">You have</p><SkillChips skills={gaps.matched_skills} tone="match" />
                <p className="meta-label">Missing</p><SkillChips skills={gaps.missing_skills} tone="missing" />
              </div>
              <div className="space-y-4">
                <p className="leading-relaxed text-on-surface">{gaps.overview}</p>
                {gaps.gaps.map((g) => (
                  <div key={g.skill} className="rounded-xl bg-surface-container-lowest p-5 shadow-ambient">
                    <div className="mb-2 flex items-center justify-between">
                      <p className="font-headline font-bold text-primary">{g.skill}</p>
                      <span className={cn("rounded-md px-2 py-0.5 text-[10px] font-bold uppercase", g.importance === "High" ? "bg-error-container text-on-error-container" : g.importance === "Medium" ? "bg-warning-light text-warning" : "bg-surface-container-high text-on-surface-variant")}>{g.importance} · ~{g.estimated_weeks} wk</span>
                    </div>
                    <p className="text-sm text-on-surface-variant">{g.why_it_matters}</p>
                    <p className="mt-2 text-sm text-on-surface"><Icon name="school" className="mr-1 align-[-3px] text-[16px] text-secondary" />{g.how_to_learn}</p>
                  </div>
                ))}
                {!!gaps.strengths_to_highlight.length && <p className="text-sm text-on-surface-variant"><b>Highlight:</b> {gaps.strengths_to_highlight.join(" · ")}</p>}
              </div>
            </div>
          )}
        </TabsContent>

        <TabsContent value="chat" className="pt-4">
          <div className="flex h-[560px] flex-col overflow-hidden rounded-xl bg-surface-container-lowest shadow-ambient">
            <div className="flex-1 space-y-4 overflow-y-auto p-6">
              {messages.map((m, i) => (
                <div key={i} className={cn("max-w-[80%] whitespace-pre-line rounded-xl px-4 py-3 text-sm", m.role === "user" ? "ml-auto bg-primary text-white" : "bg-surface-container-low text-on-surface")}>
                  {m.content}
                </div>
              ))}
              {busy === "chat" && <div className="w-24 rounded-xl bg-surface-container-low px-4 py-3"><span className="animate-pulse text-on-surface-variant">• • •</span></div>}
              <div ref={endRef} />
            </div>
            <form onSubmit={send} className="flex gap-3 bg-surface-container-low p-4">
              <Input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask the coach…" disabled={!hasResume} className="bg-surface-container-lowest" />
              <Button type="submit" disabled={!hasResume || busy === "chat" || !input.trim()}><Icon name="send" className="text-[18px]" /></Button>
            </form>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
