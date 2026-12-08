'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Plus, Send, Calendar, FileText, CheckCircle2, Clock, Edit, Trash2 } from 'lucide-react';
import { useBusiness, PageHead, EmptyState, LoadingBlock } from '@/components/dash/primitives';
import { apiClient } from '@/lib/api';
import { cn } from '@/lib/utils';

type Post = {
  id: string;
  title: string;
  content: string;
  status: 'DRAFT' | 'SCHEDULED' | 'PUBLISHED';
  scheduledAt?: string;
  publishedAt?: string;
  createdAt: string;
};

type StatusConfig = {
  [key in Post['status']]: { label: string; variant: 'default' | 'secondary' | 'outline'; icon: any };
};

const STATUS_CONFIG: StatusConfig = {
  DRAFT: { label: 'Draft', variant: 'secondary', icon: FileText },
  SCHEDULED: { label: 'Scheduled', variant: 'outline', icon: Clock },
  PUBLISHED: { label: 'Published', variant: 'default', icon: CheckCircle2 },
};

export default function PostsPage() {
  const { business, loading: bizLoading } = useBusiness();
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [activeTab, setActiveTab] = useState('ALL');
  const [formData, setFormData] = useState({ title: '', content: '', status: 'DRAFT' as Post['status'] });
  const [submitting, setSubmitting] = useState(false);

  const loadPosts = async () => {
    if (!business) return;
    setLoading(true);
    try {
      const res = await apiClient.get(`/posts/${business.id}?limit=50`);
      setPosts(res.data || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadPosts(); }, [business?.id]);

  const handleCreate = async () => {
    if (!formData.title.trim() || !formData.content.trim()) return;
    setSubmitting(true);
    try {
      await apiClient.post(`/posts/${business?.id}`, formData);
      setShowForm(false);
      setFormData({ title: '', content: '', status: 'DRAFT' });
      loadPosts();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this post?')) return;
    try {
      await apiClient.delete(`/posts/${id}`);
      loadPosts();
    } catch {
      // handle error
    }
  };

  const filterPosts = (status: Post['status'] | 'ALL') => {
    if (status === 'ALL') return posts;
    return posts.filter(p => p.status === status);
  };

  if (bizLoading) return <LoadingBlock />;

  return (
    <div className="space-y-6">
      <PageHead
        title="Content & Posts"
        sub="Manage your Google Business Profile posts"
        action={
          <Button onClick={() => setShowForm(!showForm)}>
            <Plus size={16} className="mr-2" />
            Create Post
          </Button>
        }
      />

      {/* Create Post Form */}
      {showForm && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">New Post</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <label className="text-sm font-medium mb-2 block">Title</label>
              <Input
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                placeholder="Post title..."
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">Content</label>
              <Textarea
                value={formData.content}
                onChange={(e) => setFormData({ ...formData, content: e.target.value })}
                placeholder="What's new with your business?"
                rows={4}
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">Status</label>
              <select
                value={formData.status}
                onChange={(e) => setFormData({ ...formData, status: e.target.value as Post['status'] })}
                className="w-full rounded-md border border-input px-3 py-2 text-sm"
              >
                <option value="DRAFT">Draft</option>
                <option value="SCHEDULED">Scheduled</option>
                <option value="PUBLISHED">Publish Now</option>
              </select>
            </div>
            <div className="flex gap-2">
              <Button onClick={handleCreate} disabled={submitting || !formData.title || !formData.content}>
                {submitting ? 'Creating...' : 'Create Post'}
              </Button>
              <Button variant="outline" onClick={() => setShowForm(false)}>Cancel</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Posts Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList>
          <TabsTrigger value="ALL">All</TabsTrigger>
          <TabsTrigger value="DRAFT">Drafts</TabsTrigger>
          <TabsTrigger value="SCHEDULED">Scheduled</TabsTrigger>
          <TabsTrigger value="PUBLISHED">Published</TabsTrigger>
        </TabsList>

        {['ALL', 'DRAFT', 'SCHEDULED', 'PUBLISHED'].map((status) => (
          <TabsContent key={status} value={status}>
            <Card>
              <CardContent className="p-0">
                {filterPosts(status as Post['status'] | 'ALL').length === 0 ? (
                  <EmptyState
                    title="No posts yet"
                    body="WALKIN AI will create your first post soon."
                    icon={<FileText size={32} className="text-primary" />}
                  />
                ) : (
                  <div className="divide-y divide-border">
                    {filterPosts(status as Post['status'] | 'ALL').map((post) => {
                      const statusConfig = STATUS_CONFIG[post.status];
                      const StatusIcon = statusConfig.icon;
                      return (
                        <div key={post.id} className="p-4 hover:bg-muted/30 transition-colors">
                          <div className="flex items-start justify-between gap-4">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 mb-1">
                                <h3 className="font-medium truncate">{post.title}</h3>
                                <Badge variant={statusConfig.variant} className="shrink-0">
                                  <StatusIcon size={12} className="mr-1" />
                                  {statusConfig.label}
                                </Badge>
                              </div>
                              <p className="text-sm text-muted-foreground line-clamp-2">{post.content}</p>
                              <div className="flex items-center gap-3 mt-2 text-xs text-muted-foreground">
                                <span>Created {new Date(post.createdAt).toLocaleDateString()}</span>
                                {post.scheduledAt && (
                                  <span className="flex items-center gap-1">
                                    <Calendar size={12} />
                                    Scheduled {new Date(post.scheduledAt).toLocaleDateString()}
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="flex gap-1 shrink-0">
                              <Button size="sm" variant="ghost" className="h-8 w-8 p-0">
                                <Edit size={14} />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-8 w-8 p-0 text-red-600 hover:text-red-700"
                                onClick={() => handleDelete(post.id)}
                              >
                                <Trash2 size={14} />
                              </Button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
