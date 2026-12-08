'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useBusiness, PageHead, EmptyState, LoadingBlock } from '@/components/dash/primitives';
import { apiClient } from '@/lib/api';
import { Trophy, Plus, ExternalLink, Star } from 'lucide-react';

interface Competitor {
  id: string;
  name: string;
  category?: string;
  avgRating?: number;
  reviewCount?: number;
}

export default function CompetitorsPage() {
  const { business, loading: bizLoading } = useBusiness();
  const [items, setItems] = useState<Competitor[]>([]);
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');

  const load = async () => {
    if (!business) return;
    setLoading(true);
    try {
      const r: any = await apiClient.get(`/competitors/${business.id}`);
      setItems((r.data || []).sort((a: Competitor, b: Competitor) => a.name.localeCompare(b.name)));
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [business?.id]);

  const handleAdd = async () => {
    if (!name.trim() || !business) return;
    setAdding(true);
    try {
      const r: any = await apiClient.post(`/competitors/${business.id}`, { name: name.trim(), category: category.trim() || undefined });
      setItems((prev) => [...prev, r.data || r].sort((a, b) => a.name.localeCompare(b.name)));
      setName('');
      setCategory('');
    } catch {
      // silent
    } finally {
      setAdding(false);
    }
  };

  if (bizLoading) return <LoadingBlock />;
  if (!business) {
    return (
      <div className="space-y-4">
        <PageHead title="Competitors" sub="Track and compare with your competitors" />
        <Card><CardContent className="py-12 text-center text-sm text-muted-foreground">Set up your business first.</CardContent></Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHead title="Competitors" sub="Track and compare with your competitors" />

      {/* Add Competitor */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Add Competitor</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-2">
            <Input placeholder="Competitor name" value={name} onChange={(e) => setName(e.target.value)} className="flex-1" />
            <Input placeholder="Category (optional)" value={category} onChange={(e) => setCategory(e.target.value)} className="flex-1" />
            <Button size="sm" onClick={handleAdd} disabled={adding || !name.trim()}>
              <Plus size={14} className="mr-1" /> Add
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Competitor List */}
      {items.length === 0 ? (
        <Card>
          <CardContent className="py-16">
            <EmptyState
              title="No competitors tracked"
              body="Add competitors to see how you compare."
              icon={<Trophy size={32} className="text-muted-foreground" />}
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((comp) => (
            <Card key={comp.id} className="hover:shadow-md transition-shadow">
              <CardContent className="p-6">
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <h3 className="font-semibold text-base">{comp.name}</h3>
                    {comp.category && <p className="text-xs text-muted-foreground mt-0.5">{comp.category}</p>}
                  </div>
                  <Trophy size={18} className="text-primary" />
                </div>
                <div className="flex items-center gap-4 text-sm text-muted-foreground">
                  {comp.avgRating != null && (
                    <div className="flex items-center gap-1">
                      <Star size={14} className="text-yellow-500" />
                      <span className="font-medium text-foreground">{comp.avgRating.toFixed(1)}</span>
                    </div>
                  )}
                  {comp.reviewCount != null && <span>{comp.reviewCount} reviews</span>}
                </div>
                <Button variant="ghost" size="sm" className="mt-4 text-xs w-full">
                  <ExternalLink size={12} className="mr-1" /> View Comparison
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
