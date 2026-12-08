'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { RefreshCw, AlertTriangle, RotateCcw, Inbox, Check, X, Clock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { apiClient } from '@/lib/api';

interface Task {
  id: string;
  type: string;
  title: string;
  status: string;
  priority: string;
  error: string | null;
  createdAt: string;
  agent: { name: string; code: string } | null;
}

/** A PENDING ActionApproval row (the owner's "needs your tap" queue). */
interface PendingApproval {
  id: string;
  businessId: string;
  actionType: string;
  actionData: Record<string, any> | null;
  agentName: string;
  reason: string;
  riskLevel: string;
  status: string;
  createdAt: string;
}

const ACTION_LABELS: Record<string, string> = {
  POST_PUBLISH: 'Publish a GBP post',
  REVIEW_REPLY: 'Reply to a Google review',
  CITATION_FIX: 'Fix a business listing (NAP)',
  PROFILE_PATCH: 'Update your Google profile',
};

function approvalSummary(a: PendingApproval): string {
  const data = a.actionData || {};
  switch (a.actionType) {
    case 'POST_PUBLISH':
      return data.topic ? `Scheduled ${data.topic.toLowerCase()} post` : 'Scheduled post';
    case 'REVIEW_REPLY':
      return data.rating != null ? `Reply to a ${data.rating}★ review` : 'Reply to a review';
    case 'CITATION_FIX':
      return 'Correct one of your directory listings';
    default:
      return a.reason || a.actionType;
  }
}

export function ActionCenter() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [pending, setPending] = useState<PendingApproval[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState<string | null>(null);
  const [deciding, setDeciding] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    fetchTasks();
  }, []);

  const fetchTasks = async () => {
    setIsLoading(true);
    setError(null);
    try {
      // The approvals fetch failing (older backend, role-gated) must not break
      // the activity view — it degrades to "no pending items".
      const [data, approvals] = await Promise.all([
        apiClient.get('/tasks', { params: { limit: 50 } }),
        apiClient.get('/approvals', { params: { status: 'PENDING' } }).catch(() => []),
      ]);
      setTasks(data.data || []);
      setPending(Array.isArray(approvals) ? approvals : []);
    } catch (err: any) {
      console.error('Failed to fetch tasks:', err);
      setError('Could not load tasks. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const decide = async (approval: PendingApproval, verdict: 'approve' | 'reject') => {
    setDeciding(approval.id);
    setNote(null);
    try {
      const url =
        verdict === 'approve'
          ? `/approvals/${approval.id}/approve`
          : `/approvals/${approval.id}/reject`;
      await apiClient.post(url, verdict === 'reject' ? { reason: 'Rejected in dashboard' } : {});
      setNote(
        verdict === 'approve'
          ? 'Approved — your team will publish it on the next run (it reaches Google within minutes).'
          : 'Rejected — that action will not be taken.',
      );
      fetchTasks();
    } catch (err: any) {
      setNote(err?.response?.data?.message || 'Could not update that approval. Please try again.');
    } finally {
      setDeciding(null);
    }
  };

  const retryTask = async (task: Task) => {
    setRetrying(task.id);
    try {
      await apiClient.post(`/tasks/${task.id}/retry`);
      fetchTasks();
    } catch (err: any) {
      alert(err?.response?.data?.message || 'We could not try again just now. Please refresh in a moment.');
    } finally {
      setRetrying(null);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status?.toUpperCase()) {
      case 'COMPLETED': return 'bg-green-100 text-green-800';
      case 'RUNNING': return 'bg-blue-100 text-blue-800';
      case 'FAILED': return 'bg-red-100 text-red-800';
      case 'PENDING':
      case 'QUEUED': return 'bg-yellow-100 text-yellow-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  const humanStatus = (status: string) => {
    switch (status?.toUpperCase()) {
      case 'COMPLETED': return 'Done';
      case 'RUNNING': return 'Working on it';
      case 'FAILED': return 'Needs a try';
      case 'PENDING':
      case 'QUEUED': return 'Queued up';
      default: return status;
    }
  };

  if (isLoading && tasks.length === 0 && pending.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-muted-foreground">
        <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> Loading tasks…
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Recent Activity</h1>
          <p className="text-muted-foreground">
            Everything your growth team has done for your business — and what needs your tap.
          </p>
        </div>
        <Button variant="outline" onClick={fetchTasks} disabled={isLoading}>
          <RefreshCw size={16} className={isLoading ? 'animate-spin' : ''} />
          Refresh
        </Button>
      </div>

      {note && <div className="rounded-lg bg-blue-50 p-4 text-sm text-blue-700">{note}</div>}
      {error && <div className="rounded-lg bg-red-50 p-4 text-sm text-red-700">{error}</div>}

      {/* Tier B queue — high-risk actions the team drafted that only ship when
          the owner taps Approve (never silent, per the plan's two-tier rule). */}
      <Card>
        <CardContent className="p-0">
          <div className="border-b border-border p-4">
            <div className="flex items-center gap-2 font-semibold">
              <Clock size={16} className="text-amber-600" />
              Needs your approval
              {pending.length > 0 && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">
                  {pending.length}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Offers, events, negative-review replies and listing fixes never publish on their own — you tap here.
            </p>
          </div>
          {pending.length === 0 ? (
            <div className="p-10 text-center text-muted-foreground">
              <Inbox className="mx-auto mb-2 text-3xl opacity-40" />
              Nothing waiting on you right now.
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {pending.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <div className="font-medium">
                      {ACTION_LABELS[a.actionType] || approvalSummary(a)}
                      <span className="ml-2 text-xs font-normal text-muted-foreground">
                        by {a.agentName || 'your team'}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <span
                        className={cn(
                          'rounded-full px-2 py-0.5 font-semibold',
                          a.riskLevel === 'HIGH' ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-800',
                        )}
                      >
                        {a.riskLevel || 'MEDIUM'} risk
                      </span>
                      <span>{new Date(a.createdAt).toLocaleString()}</span>
                    </div>
                    <div className="mt-1 max-w-xl text-xs text-muted-foreground">{a.reason}</div>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <Button size="sm" onClick={() => decide(a, 'approve')} disabled={deciding === a.id}>
                      <Check size={14} /> {deciding === a.id ? 'Saving…' : 'Approve'}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => decide(a, 'reject')} disabled={deciding === a.id}>
                      <X size={14} /> Reject
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border">
                <th className="text-left p-4 font-medium">What we did</th>
                <th className="text-left p-4 font-medium">Done by</th>
                <th className="text-left p-4 font-medium">Status</th>
                <th className="text-left p-4 font-medium">When</th>
                <th className="text-left p-4 font-medium"></th>
              </tr>
            </thead>
            <tbody>
              {tasks.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-10 text-center text-muted-foreground">
                    <Inbox className="mx-auto mb-2 text-3xl opacity-40" />
                    Nothing here yet. When your team does something for your business, you&apos;ll see it here.
                  </td>
                </tr>
              ) : (
                tasks.map((task) => (
                  <tr key={task.id} className="border-b border-border hover:bg-accent/50 align-top">
                    <td className="p-4">
                      <div className="font-medium">{task.title || 'Business task'}</div>
                      {task.error && (
                        <div className="mt-2 flex items-start gap-1 text-xs text-red-600 max-w-xs">
                          <AlertTriangle size={12} className="mt-0.5 shrink-0" />
                          <span className="line-clamp-2">{task.error}</span>
                        </div>
                      )}
                    </td>
                    <td className="p-4">{task.agent?.name || 'Your team'}</td>
                    <td className="p-4">
                      <span className={cn('px-2 py-1 rounded-full text-xs font-medium', getStatusColor(task.status))}>
                        {humanStatus(task.status)}
                      </span>
                    </td>
                    <td className="p-4 whitespace-nowrap text-sm text-muted-foreground">
                      {new Date(task.createdAt).toLocaleDateString()}
                    </td>
                    <td className="p-4">
                      {task.status === 'FAILED' && (
                        <Button size="sm" variant="outline" onClick={() => retryTask(task)} disabled={retrying === task.id}>
                          <RotateCcw size={13} />
                          {retrying === task.id ? 'Trying again…' : 'Try again'}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
