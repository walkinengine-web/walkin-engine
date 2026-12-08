'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Plus, RefreshCw, CheckCircle2 } from 'lucide-react';
import { apiClient } from '@/lib/api';
import { useBusiness, PageHead, KpiCard, StatusPill, EmptyState, LoadingBlock, RefreshButton } from '@/components/dash/primitives';

export default function ContentPage() {
  const { business, loading: bizLoading } = useBusiness();
  const [overview, setOverview] = useState<any>(null);
  const [posts, setPosts] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState('');
  const [creating, setCreating] = useState(false);
  const [newPost, setNewPost] = useState('');
  const [newTopic, setNewTopic] = useState('');

  const load = () => {
    if (!business) return;
    setLoading(true);
    Promise.allSettled([
      apiClient.get(`/marketing/overview/${business.id}`).then((r: any) => setOverview(r?.data ?? null)),
      apiClient.get('/marketing/posts', { params: { businessId: business.id, limit: 25 } }).then((r: any) => setPosts(r?.data || [])),
    ]).finally(() => setLoading(false));
  };

  useEffect(load, [business?.id]);

  async function createPost() {
    if (!newPost.trim()) return;
    setCreating(true);
    setMsg('');
    try {
      await apiClient.post(`/gbp-reviews-posts/${business.id}/posts`, { content: newPost, topic: newTopic || undefined });
      setNewPost('');
      setNewTopic('');
      setMsg('Post drafted. Approve it below to queue it for your Google Business Profile.');
      load();
    } catch (e: any) {
      setMsg(e?.response?.data?.message || 'Could not create the post draft.');
    } finally {
      setCreating(false);
    }
  }

  async function approveThenPublish(id: string) {
    setMsg('');
    try {
      await apiClient.post(`/gbp-reviews-posts/${business.id}/posts/${id}/approve`, {});
      const r: any = await apiClient.post(`/gbp-reviews-posts/${business.id}/posts/${id}/publish`, {});
      // The endpoint returns a raw PublishResult { published, status, approved, note } — no envelope.
      const pub = r?.status ? r : r?.data;
      setMsg(
        pub?.published || pub?.status === 'PUBLISHED'
          ? 'Post published to your Google Business Profile.'
          : `Post approved — publishing as soon as Google confirms${pub?.note ? ` (${pub.note})` : ''}.`,
      );
      load();
    } catch (e: any) {
      setMsg(e?.response?.data?.message || 'Could not complete publishing. It stays approved and will retry.');
    }
  }

  if (bizLoading) return <LoadingBlock />;
  if (!business)
    return (
      <div className="space-y-4">
        <PageHead title="Content & GBP Posts" />
        <EmptyState title="No business yet" body="Complete onboarding first to plan and publish content." />
      </div>
    );

  return (
    <div className="space-y-4">
      <PageHead title="Content & GBP Posts" sub="Plan posts and content for your local audience. Publishing is approval-based.">
        <RefreshButton onRefresh={load} loading={loading} />
      </PageHead>

      {msg && <div className="rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-sm">{msg}</div>}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Total posts" value={overview?.totalPosts ?? '—'} />
        <KpiCard label="Published" value={overview?.publishedPosts ?? '—'} tone="up" />
        <KpiCard label="Drafts" value={overview?.draftPosts ?? '—'} />
        <KpiCard label="Scheduled" value={overview?.scheduledPosts ?? '—'} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>New post draft</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <input value={newTopic} onChange={(e) => setNewTopic(e.target.value)} placeholder="Topic (optional, e.g. Offer)" className="w-56 rounded-md border border-input px-3 py-1.5 text-sm" />
          <textarea value={newPost} onChange={(e) => setNewPost(e.target.value)} rows={2} placeholder="Write the post…" className="w-full rounded-md border border-input px-3 py-2 text-sm" />
          <button onClick={createPost} disabled={creating || !newPost.trim()} className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50">
            {creating ? <RefreshCw size={12} className="animate-spin" /> : <Plus size={13} />} Create draft
          </button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Posts</CardTitle>
        </CardHeader>
        <CardContent>
          {posts.length === 0 ? (
            <EmptyState title="No posts yet" body="Create a draft above, or let the AI team prepare your content calendar — you approve before anything publishes." />
          ) : (
            <div className="space-y-3">
              {posts.map((p: any) => (
                <div key={p.id} className="rounded-lg border p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      {p.topic && <p className="text-xs font-semibold text-primary">{p.topic}</p>}
                      <p className="mt-1 whitespace-pre-wrap text-sm">{p.content}</p>
                    </div>
                    <StatusPill status={p.status} />
                  </div>
                  <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
                    <span>{p.publishedAt ? `Published ${new Date(p.publishedAt).toLocaleDateString()}` : p.scheduledAt ? `Scheduled ${new Date(p.scheduledAt).toLocaleDateString()}` : `Created ${new Date(p.createdAt).toLocaleDateString()}`}</span>
                    {p.status === 'DRAFT' && (
                      <button onClick={() => approveThenPublish(p.id)} className="inline-flex items-center gap-1.5 font-semibold text-primary">
                        <CheckCircle2 size={13} /> Approve & publish
                      </button>
                    )}
                    {p.status === 'PUBLISHED' && p.publishedUrl && (
                      <a href={p.publishedUrl} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">View on Google</a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
