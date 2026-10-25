"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import apiClient from "@/lib/api/client";

export type Role = "hr_admin" | "hiring_manager" | "it_admin" | "employee" | "candidate";

export const STAFF_ROLES: Role[] = ["hr_admin", "hiring_manager", "it_admin"];

export const ROLE_LABEL: Record<Role, string> = {
  hr_admin: "HR Admin",
  hiring_manager: "Hiring Manager",
  it_admin: "IT / Admin",
  employee: "Employee",
  candidate: "Candidate",
};

export interface Me {
  user_id: string;
  email: string;
  role: Role;
  full_name: string | null;
  candidate_id: string | null;
  employee: { id: string; employee_id: string; status: string; designation: string; department: string } | null;
  profile: {
    full_name: string;
    cnic: string | null;
    phone: string | null;
    headline: string | null;
    location: string | null;
    links: Record<string, string>;
    resume_filename: string | null;
    resume_path: string | null;
    skills: string[];
    parsed_profile: Record<string, unknown> | null;
  } | null;
}

interface AuthContextValue {
  session: Session | null;
  me: Me | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<Me>;
  signOut: () => Promise<void>;
  refresh: () => Promise<Me | null>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function homeForRole(role: Role | undefined | null): string {
  if (!role) return "/login";
  if (role === "candidate") return "/candidate";
  if (role === "employee") return "/employee";
  return "/hr";
}

export function isStaff(role: Role | undefined | null): boolean {
  return !!role && STAFF_ROLES.includes(role);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  const lastMeError = useRef<number | undefined>(undefined);

  const loadMe = useCallback(async (): Promise<Me | null> => {
    try {
      const { data } = await apiClient.get<Me>("/auth/me");
      lastMeError.current = undefined;
      setMe(data);
      return data;
    } catch (err) {
      // status is undefined for network errors/timeouts (e.g. the API is waking from scale-to-zero)
      lastMeError.current = (err as { status?: number }).status ?? 0;
      setMe(null);
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      setSession(data.session);
      if (data.session) await loadMe();
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next);
      if (event === "SIGNED_OUT") setMe(null);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [loadMe]);

  const signIn = useCallback(async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
    setSession(data.session);
    let profile = await loadMe();
    if (!profile && (lastMeError.current === 0 || (lastMeError.current ?? 0) >= 500)) {
      // The API sleeps when idle; give it one more chance after it wakes up
      profile = await loadMe();
    }
    if (!profile) {
      const status = lastMeError.current;
      if (status === 403) throw new Error("Signed in, but your account has no Recruito role yet. Contact HR.");
      throw new Error("The server is starting up — please try again in a minute.");
    }
    return profile;
  }, [loadMe]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setSession(null);
    setMe(null);
  }, []);

  return (
    <AuthContext.Provider value={{ session, me, loading, signIn, signOut, refresh: loadMe }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
