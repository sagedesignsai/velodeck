'use client';

import { useCallback, useEffect, useState } from 'react';
import type { TargetDaw } from '@velodeck/shared';
import { getAuthHeaders } from '@/lib/auth-client';
import { useAuth } from './use-auth';

export interface ProjectSummary {
  id: string;
  title: string;
  targetDaw: TargetDaw;
  bpm: number;
  loopBars: number;
  musicalKey: string;
  scale: string;
  timeSignature: string;
  updatedAt: string;
}

export function useProjects() {
  const { isAuthenticated, isPending: authPending } = useAuth();
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchProjects = useCallback(async () => {
    if (!isAuthenticated) {
      setProjects([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/projects', {
        headers: { ...getAuthHeaders() },
      });
      if (!res.ok) {
        throw new Error('Failed to load projects');
      }
      const data = (await res.json()) as { projects: ProjectSummary[] };
      setProjects(data.projects ?? []);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!authPending) {
      void fetchProjects();
    }
  }, [authPending, fetchProjects]);

  async function createProject(input: {
    title: string;
    targetDaw: TargetDaw;
    bpm: number;
    musicalKey: string;
    scale: string;
    starterId?: string;
  }): Promise<ProjectSummary | null> {
    const res = await fetch('/api/projects', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify(input),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { project: ProjectSummary };
    setProjects((prev) => [data.project, ...prev]);
    return data.project;
  }

  async function deleteProject(id: string): Promise<boolean> {
    const res = await fetch(`/api/projects/${id}`, {
      method: 'DELETE',
      headers: { ...getAuthHeaders() },
    });
    if (!res.ok) return false;
    setProjects((prev) => prev.filter((p) => p.id !== id));
    return true;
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
