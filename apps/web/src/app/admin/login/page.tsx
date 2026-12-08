'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-provider';
import { Loader2 } from 'lucide-react';

export default function AdminLoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const router = useRouter();
  const { login, user, isLoading: authLoading } = useAuth();

  useEffect(() => {
    if (authLoading) return;
    if (user?.role === 'SUPER_ADMIN') {
      router.replace('/admin');
    }
  }, [user, authLoading, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      await login(email, password, true);
    } catch (err: any) {
      setError(err.message || 'Invalid credentials. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center" style={{ background: '#0a0e12' }}>
      <div style={{
        width: '100%', maxWidth: 420,
        border: '1px solid #ffffff12', borderRadius: 20,
        padding: 40,
        background: 'linear-gradient(160deg, #111820f5, #0a0f14f7)',
        boxShadow: '0 20px 60px #000a',
        margin: '0 16px'
      }}>
        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <div style={{
            width: 44, height: 44, borderRadius: 14,
            background: 'linear-gradient(135deg, #f59e0b, #d97706)',
            display: 'inline-grid', placeItems: 'center', color: '#1a1100', fontSize: 22, fontWeight: 900,
            marginBottom: 16
          }}>&#9733;</div>
          <h1 style={{ fontSize: 26, fontWeight: 800, color: '#f3f4f6', margin: '0 0 6px', letterSpacing: -0.8 }}>
            Platform Administration
          </h1>
          <p style={{ color: '#6b7280', fontSize: 13, margin: 0 }}>
            Authorized operators only. All actions are logged.
          </p>
        </div>

        {/* Warning badge */}
        <div style={{
          background: '#fef3c712', border: '1px solid #f59e0b33', borderRadius: 10,
          padding: '10px 14px', marginBottom: 24, fontSize: 11, color: '#fcd34d',
          display: 'flex', alignItems: 'center', gap: 8
        }}>
          <span style={{ fontSize: 14 }}>&#9888;</span>
          Restricted access. Unauthorized use is monitored.
        </div>

        <form onSubmit={handleSubmit}>
          {error && (
            <div style={{
              background: '#dc262612', color: '#fca5a5', border: '1px solid #dc262644',
              borderRadius: 9, padding: 11, fontSize: 12, marginBottom: 16
            }}>
              {error}
            </div>
          )}

          <div style={{ marginBottom: 16 }}>
            <label style={{ display: 'block', fontSize: 12, color: '#9ca3af', fontWeight: 600, marginBottom: 7 }}>
              Operator email
            </label>
            <input
              id="admin-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@walkinengine.com"
              required
              disabled={isLoading}
              style={{
                width: '100%', height: 46, borderRadius: 9, border: '1px solid #ffffff18',
                background: '#080b0e', color: 'white', padding: '0 14px', outline: 'none',
                font: 'inherit', fontSize: 13, boxSizing: 'border-box'
              }}
            />
          </div>

          <div style={{ marginBottom: 20 }}>
            <label style={{ display: 'block', fontSize: 12, color: '#9ca3af', fontWeight: 600, marginBottom: 7 }}>
              Password
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="admin-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                minLength={8}
                required
                disabled={isLoading}
                style={{
                  width: '100%', height: 46, borderRadius: 9, border: '1px solid #ffffff18',
                  background: '#080b0e', color: 'white', padding: '0 44px 0 14px', outline: 'none',
                  font: 'inherit', fontSize: 13, boxSizing: 'border-box'
                }}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                style={{
                  position: 'absolute', right: 12, top: 14, border: 0, background: 'none',
                  color: '#6b7280', fontSize: 10, cursor: 'pointer', textTransform: 'uppercase' as const, fontWeight: 600
                }}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            style={{
              width: '100%', height: 48, border: 0, borderRadius: 10,
              background: 'linear-gradient(100deg, #f59e0b, #d97706)',
              color: '#1a1100', fontWeight: 800, cursor: isLoading ? 'not-allowed' : 'pointer',
              boxShadow: '0 6px 20px #f59e0b25', display: 'flex', alignItems: 'center',
              justifyContent: 'center', gap: 8, fontSize: 14
            }}
          >
            {isLoading && <Loader2 className="animate-spin" style={{ width: 16, height: 16 }} />}
            {isLoading ? 'Authenticating…' : 'Access Console →'}
          </button>
        </form>

        <p style={{ textAlign: 'center', color: '#4b5563', fontSize: 10, marginTop: 20 }}>
          WalkIn Engine Platform v1.0
        </p>
      </div>
    </div>
  );
}
