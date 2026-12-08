'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { useBusiness, PageHead, EmptyState, LoadingBlock } from '@/components/dash/primitives';
import { apiClient } from '@/lib/api';
import { Star, MessageSquare, Send, Filter } from 'lucide-react';
import { format } from 'date-fns';

type Review = {
  id: string;
  authorName: string;
  rating: number;
  comment: string;
  replyText?: string;
  hasOwnerReply: boolean;
  createdAt: string;
};

export default function ReviewsPage() {
  const { business, loading: bizLoading } = useBusiness();
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(false);
  const [filterRating, setFilterRating] = useState<number | null>(null);
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = async () => {
    if (!business) return;
    setLoading(true);
    try {
      const res = await apiClient.get(`/reviews`, { params: { businessId: business.id, limit: 50 } });
      setReviews(res.data || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [business?.id]);

  const submitReply = async (reviewId: string) => {
    if (!replyText.trim()) return;
    setSubmitting(true);
    try {
      await apiClient.post(`/reviews/${reviewId}/respond`, { text: replyText });
      setReviews((prev) => prev.map((r) => r.id === reviewId ? { ...r, replyText, hasOwnerReply: true } : r));
      setReplyTo(null);
      setReplyText('');
    } finally {
      setSubmitting(false);
    }
  };

  if (bizLoading) return <LoadingBlock />;
  if (!business) {
    return (
      <div className="space-y-4">
        <PageHead title="Reviews" sub="Monitor and respond to customer reviews" />
        <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">Please set up your business first.</CardContent></Card>
      </div>
    );
  }

  const filtered = filterRating !== null ? reviews.filter((r) => r.rating === filterRating) : reviews;

  const StarRating = ({ rating }: { rating: number }) => (
    <div className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((star) => (
        <Star key={star} size={14} className={star <= rating ? 'fill-yellow-400 text-yellow-400' : 'text-gray-300'} />
      ))}
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHead title="Reviews" sub="Monitor and respond to customer reviews" actions={
        <div className="flex items-center gap-2">
          <Filter size={16} className="text-muted-foreground" />
          <select
            value={filterRating ?? ''}
            onChange={(e) => setFilterRating(e.target.value ? Number(e.target.value) : null)}
            className="text-xs border border-input rounded-md px-2 py-1.5 bg-background"
          >
            <option value="">All ratings</option>
            <option value="5">5 stars</option>
            <option value="4">4 stars</option>
            <option value="3">3 stars</option>
            <option value="2">2 stars</option>
            <option value="1">1 star</option>
          </select>
          <Button size="sm" variant="outline" onClick={load} disabled={loading}>
            <MessageSquare size={14} />
          </Button>
        </div>
      } />

      {filtered.length === 0 ? (
        <EmptyState
          title="No reviews yet"
          body="Connect your Google Business Profile to start collecting and managing reviews."
          icon={<Star size={32} className="text-primary" />}
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((review) => (
            <Card key={review.id}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-2">
                      <p className="font-medium text-sm">{review.authorName}</p>
                      <StarRating rating={review.rating} />
                      <span className="text-xs text-muted-foreground">{format(new Date(review.createdAt), 'MMM d, yyyy')}</span>
                    </div>
                    <p className="text-sm text-muted-foreground">{review.comment}</p>
                    {review.hasOwnerReply && review.replyText && (
                      <div className="mt-3 p-3 bg-muted/50 rounded-lg">
                        <p className="text-xs font-medium text-primary mb-1">Your response:</p>
                        <p className="text-sm">{review.replyText}</p>
                      </div>
                    )}
                    {replyTo === review.id ? (
                      <div className="mt-3 space-y-2">
                        <Textarea
                          value={replyText}
                          onChange={(e) => setReplyText(e.target.value)}
                          placeholder="Write your response..."
                          className="text-sm"
                          rows={3}
                        />
                        <div className="flex gap-2">
                          <Button size="sm" onClick={() => submitReply(review.id)} disabled={submitting || !replyText.trim()}>
                            <Send size={12} /> Send
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => { setReplyTo(null); setReplyText(''); }}>
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      !review.hasOwnerReply && (
                        <Button size="sm" variant="outline" className="mt-3 text-xs" onClick={() => setReplyTo(review.id)}>
                          Respond
                        </Button>
                      )
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
