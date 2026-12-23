'use client';

import { useCallback, useEffect, useState } from 'react';
import { getAuthHeaders } from '@/lib/auth-client';
import { useAuth } from './use-auth';

export interface ProjectSummary {
  id: string;
  title: string;
  bpm: number;
  loopBars: number;
  musicalKey: string;
  scale: string;
  timeSignature: string;
  updatedAt: string;
}

export interface CreateProjectInput {
  title: string;
  bpm: number;
  musicalKey: string;
  scale: string;
  starterId?: string;
}

export interface CreateProjectResult {
  project: ProjectSummary | null;
  error: string | null;
}

const LOAD_ERROR = 'Could not load your sessions. Check your connection and try again.';
const CREATE_ERROR = 'Could not create the project. Check your connection and try again.';
const DELETE_ERROR = 'Could not delete the project. Check your connection and try again.';

async function readError(res: Response): Promise<string | null> {
  try {
    const data = (await res.json()) as { error?: unknown };
    return typeof data.error === 'string' && data.error.trim() ? data.error : null;
  } catch {
    return null;
  }
}

export function useProjects() {
  const { isAuthenticated, isPending: authPending } = useAuth();
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchProjects = useCallback(async () => {
    if (!isAuthenticated) {
      setProjects([]);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/projects', {
        headers: { ...getAuthHeaders() },
      });
      if (!res.ok) {
        throw new Error((await readError(res)) ?? LOAD_ERROR);
      }
      const data = (await res.json()) as { projects: ProjectSummary[] };
      setProjects(data.projects ?? []);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : LOAD_ERROR);
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!authPending) {
      void fetchProjects();
    }
  }, [authPending, fetchProjects]);

  async function createProject(
    input: CreateProjectInput,
  ): Promise<CreateProjectResult> {
    setError(null);
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify(input),
      });
      if (!res.ok) {
        const message = (await readError(res)) ?? CREATE_ERROR;
        setError(message);
        return { project: null, error: message };
      }
      const data = (await res.json()) as { project: ProjectSummary };
      setProjects((prev) => [data.project, ...prev]);
      return { project: data.project, error: null };
    } catch {
      setError(CREATE_ERROR);
      return { project: null, error: CREATE_ERROR };
    }
  }

  async function deleteProject(id: string): Promise<boolean> {
    setError(null);
    try {
      const res = await fetch(`/api/projects/${id}`, {
        method: 'DELETE',
        headers: { ...getAuthHeaders() },
      });
      if (!res.ok) {
        setError((await readError(res)) ?? DELETE_ERROR);
        return false;
      }
      setProjects((prev) => prev.filter((p) => p.id !== id));
      return true;
    } catch {
      setError(DELETE_ERROR);
      return false;
    }
  }

  return {
    projects,
    loading,
    error,
    isAuthenticated,
    refresh: fetchProjects,
    createProject,
    deleteProject,
  };
}
