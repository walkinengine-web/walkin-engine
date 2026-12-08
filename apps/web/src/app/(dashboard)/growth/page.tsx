'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { RefreshCw, Star, Search, Megaphone, Users, Trophy, Plus, Loader2 } from 'lucide-react';
import { apiClient } from '@/lib/api';
import { useBusiness, PageHead, KpiCard, StatusPill, EmptyState, LoadingBlock } from '@/components/dash/primitives';

type TabId = 'reviews' | 'seo' | 'posts' | 'leads' | 'competitors';

export default function GrowthPage({ searchParams }: { searchParams?: { tab?: string } }) {
  const { business, loading: bizLoading } = useBusiness();
  const [activeTab, setActiveTab] = useState<TabId>(searchParams?.tab === 'reviews' || searchParams?.tab === 'seo' || searchParams?.tab === 'posts' || searchParams?.tab === 'leads' || searchParams?.tab === 'competitors' ? searchParams.tab as TabId : 'reviews');
  const [loading, setLoading] = useState(false);

  // Reviews
  const [reviewStats, setReviewStats] = useState<any>(null);
  const [reviews, setReviews] = useState<any[]>([]);

  // SEO
  const [seoOverview, setSeoOverview] = useState<any>(null);
  const [keywords, setKeywords] = useState<any[]>([]);

  // Posts
  const [postsOverview, setPostsOverview] = useState<any>(null);
  const [posts, setPosts] = useState<any[]>([]);

  // Leads
  const [leads, setLeads] = useState<any[]>([]);

  // Competitors
  const [competitors, setCompetitors] = useState<any[]>([]);

  const loadReviews = async () => {
    if (!business) return;
    setLoading(true);
    try {
      const [statsRes, reviewsRes] = await Promise.allSettled([
        apiClient.get(`/reputation/stats/${business.id}`),
        apiClient.get('/reputation/reviews', { params: { businessId: business.id, limit: 30 } }),
      ]);
      setReviewStats(statsRes.status === 'fulfilled' ? statsRes.value?.data : null);
      setReviews(reviewsRes.status === 'fulfilled' ? reviewsRes.value?.data || [] : []);
    } finally {
      setLoading(false);
    }
  };

  const loadSeo = async () => {
    if (!business) return;
    setLoading(true);
    try {
      const [overviewRes, keywordsRes] = await Promise.allSettled([
        apiClient.get(`/seo/overview/${business.id}`),
        apiClient.get('/seo/keywords', { params: { businessId: business.id, limit: 50 } }),
      ]);
      setSeoOverview(overviewRes.status === 'fulfilled' ? overviewRes.value?.data : null);
      setKeywords(keywordsRes.status === 'fulfilled' ? keywordsRes.value?.data || [] : []);
    } finally {
      setLoading(false);
    }
  };

  const loadPosts = async () => {
    if (!business) return;
    setLoading(true);
    try {
      const [overviewRes, postsRes] = await Promise.allSettled([
        apiClient.get(`/marketing/overview/${business.id}`),
        apiClient.get('/marketing/posts', { params: { businessId: business.id, limit: 25 } }),
      ]);
      setPostsOverview(overviewRes.status === 'fulfilled' ? overviewRes.value?.data : null);
      setPosts(postsRes.status === 'fulfilled' ? postsRes.value?.data || [] : []);
    } finally {
      setLoading(false);
    }
  };

  const loadLeads = async () => {
    if (!business) return;
    setLoading(true);
    try {
      const res = await apiClient.get('/marketing/leads', { params: { businessId: business.id, limit: 50 } });
      setLeads(res?.data || []);
    } finally {
      setLoading(false);
    }
  };

  const loadCompetitors = async () => {
    if (!business) return;
    setLoading(true);
    try {
      const res = await apiClient.get(`/seo/competitors/${business.id}`);
      setCompetitors(res?.data || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!business) return;
    switch (activeTab) {
      case 'reviews':
        loadReviews();
        break;
      case 'seo':
        loadSeo();
        break;
      case 'posts':
        loadPosts();
        break;
      case 'leads':
        loadLeads();
        break;
      case 'competitors':
        loadCompetitors();
        break;
    }
  }, [business?.id, activeTab]);

  if (bizLoading) return <LoadingBlock />;
  if (!business) {
    return (
      <div className="space-y-4">
        <PageHead title="Growth" sub="Manage your reviews, SEO, posts, and leads" />
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <p className="text-sm text-muted-foreground">Please set up your business first.</p>
            <Button className="mt-4" onClick={() => window.location.href = '/onboarding'}>
              Go to onboarding
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHead title="Growth" sub="Manage your reviews, SEO, posts, and leads" />

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as TabId)}>
        <TabsList className="grid w-full grid-cols-5">
          <TabsTrigger value="reviews" className="flex items-center gap-2">
            <Star size={14} /> Reviews
          </TabsTrigger>
          <TabsTrigger value="seo" className="flex items-center gap-2">
            <Search size={14} /> SEO
          </TabsTrigger>
          <TabsTrigger value="posts" className="flex items-center gap-2">
            <Megaphone size={14} /> Posts
          </TabsTrigger>
          <TabsTrigger value="leads" className="flex items-center gap-2">
            <Users size={14} /> Leads
          </TabsTrigger>
          <TabsTrigger value="competitors" className="flex items-center gap-2">
            <Trophy size={14} /> Competitors
          </TabsTrigger>
        </TabsList>

        <TabsContent value="reviews" className="space-y-4">
          {reviewStats && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <KpiCard label="Average Rating" value={reviewStats.avgRating || '—'} />
              <KpiCard label="Total Reviews" value={reviewStats.totalReviews || 0} />
              <KpiCard label="Response Rate" value={reviewStats.responseRate || '—'} />
            </div>
          )}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Recent Reviews</CardTitle>
            </CardHeader>
            <CardContent>
              {reviews.length === 0 ? (
                <EmptyState
                  title="No reviews yet"
                  body="Your Google reviews will appear here automatically once you connect your Google Business Profile."
                  icon={<Star size={32} className="text-yellow-500" />}
                />
              ) : (
                <div className="space-y-3">
                  {reviews.slice(0, 10).map((review: any) => (
                    <div key={review.id} className="border-b border-border pb-3 last:border-0">
                      <div className="flex items-start justify-between">
                        <div>
                          <p className="font-medium text-sm">{review.authorName || 'Anonymous'}</p>
                          <p className="text-xs text-muted-foreground mt-1">{review.text?.slice(0, 120) || 'No text'}</p>
                          <p className="text-xs text-muted-foreground mt-1">{new Date(review.createdAt).toLocaleDateString()}</p>
                        </div>
                        <div className="flex items-center gap-1">
                          <Star size={14} className="text-yellow-500" />
                          <span className="text-sm font-medium">{review.rating || '—'}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="seo" className="space-y-4">
          {seoOverview && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <KpiCard label="Avg Rank" value={`#${seoOverview.avgRank || '—'}`} />
              <KpiCard label="Keywords Tracked" value={keywords.length} />
              <KpiCard label="Top 5 Rankings" value={keywords.filter((k: any) => k.position <= 5).length} />
            </div>
          )}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Keywords</CardTitle>
            </CardHeader>
            <CardContent>
              {keywords.length === 0 ? (
                <EmptyState
                  title="No keywords tracked yet"
                  body="AI will automatically track keywords for your business. Check back soon!"
                  icon={<Search size={32} className="text-blue-500" />}
                />
              ) : (
                <div className="space-y-2">
                  {keywords.slice(0, 20).map((kw: any) => (
                    <div key={kw.id} className="flex items-center justify-between border-b border-border pb-2 last:border-0">
                      <span className="text-sm font-medium">{kw.term}</span>
                      <span className="text-sm text-muted-foreground">#{kw.position || '—'}</span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="posts" className="space-y-4">
          {postsOverview && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <KpiCard label="Published" value={postsOverview.publishedCount || 0} />
              <KpiCard label="Scheduled" value={postsOverview.scheduledCount || 0} />
              <KpiCard label="Drafts" value={postsOverview.draftCount || 0} />
            </div>
          )}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Recent Posts</CardTitle>
            </CardHeader>
            <CardContent>
              {posts.length === 0 ? (
                <EmptyState
                  title="No posts yet"
                  body="Your first weekly post will be ready in 24 hours. AI will create engaging content for your business."
                  icon={<Megaphone size={32} className="text-primary" />}
                />
              ) : (
                <div className="space-y-3">
                  {posts.slice(0, 10).map((post: any) => (
                    <div key={post.id} className="border-b border-border pb-3 last:border-0">
                      <p className="font-medium text-sm">{post.title || 'Untitled'}</p>
                      <p className="text-xs text-muted-foreground mt-1">{post.text?.slice(0, 120) || ''}</p>
                      <div className="flex items-center gap-2 mt-2">
                        <StatusPill status={post.status} />
                        <span className="text-xs text-muted-foreground">{new Date(post.createdAt).toLocaleDateString()}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="leads" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Recent Leads</CardTitle>
            </CardHeader>
            <CardContent>
              {leads.length === 0 ? (
                <EmptyState
                  title="No leads yet"
                  body="Customer inquiries from your Google Business Profile will appear here automatically."
                  icon={<Users size={32} className="text-primary" />}
                />
              ) : (
                <div className="space-y-3">
                  {leads.slice(0, 20).map((lead: any) => (
                    <div key={lead.id} className="border-b border-border pb-3 last:border-0">
                      <p className="font-medium text-sm">{lead.name || 'Anonymous'}</p>
                      <p className="text-xs text-muted-foreground mt-1">{lead.email || lead.phone || 'No contact'}</p>
                      <div className="flex items-center gap-2 mt-2">
                        <StatusPill status={lead.status} />
                        <span className="text-xs text-muted-foreground">{new Date(lead.createdAt).toLocaleDateString()}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="competitors" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Competitors</CardTitle>
            </CardHeader>
            <CardContent>
              {competitors.length === 0 ? (
                <EmptyState
                  title="No competitors tracked"
                  body="Add competitors to see how you compare. AI can suggest relevant competitors based on your business category."
                  icon={<Trophy size={32} className="text-primary" />}
                />
              ) : (
                <div className="space-y-3">
                  {competitors.map((comp: any) => (
                    <div key={comp.id} className="flex items-center justify-between border-b border-border pb-3 last:border-0">
                      <div>
                        <p className="font-medium text-sm">{comp.name}</p>
                        <p className="text-xs text-muted-foreground">{comp.category}</p>
                      </div>
                      <div className="flex items-center gap-4">
                        <div className="text-right">
                          <p className="text-sm font-medium">{comp.rating || '—'} ★</p>
                          <p className="text-xs text-muted-foreground">{comp.reviewCount || 0} reviews</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
