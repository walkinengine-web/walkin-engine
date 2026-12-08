'use client';

import { useState } from 'react';

import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-provider';
import { Loader2 } from 'lucide-react';

export default function RegisterPage() {
  const router = useRouter();
  const { register } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [agreedToTerms, setAgreedToTerms] = useState(false);

  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    confirmPassword: '',
  });

  const update = (key: string, value: string) => setForm((f) => ({ ...f, [key]: value }));

  const handleRegister = async () => {
    if (!form.firstName.trim() || !form.email.trim() || !form.password) {
      setError('Please fill in all required fields.');
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError('Your passwords do not match.');
      return;
    }
    if (form.password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (!agreedToTerms) {
      setError('Please accept the Terms and Privacy Policy.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      await register(form.email, form.password, form.firstName, form.lastName || '');
      router.push('/onboarding');
    } catch (err: any) {
      setError(err.message || 'Registration failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen" style={{ background: '#080c0e' }}>
      {/* Left side — branding */}
      <div className="hidden lg:flex flex-1 items-center justify-center" style={{ padding: '48px 5vw' }}>
        <div style={{ maxWidth: 560 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 11, marginBottom: 48 }}>
            <div style={{
              width: 38, height: 38, borderRadius: 12,
              background: 'linear-gradient(135deg, #43dfd0, #138b82)',
              display: 'grid', placeItems: 'center', color: '#061211', fontSize: 22, fontWeight: 800
            }}>✳</div>
            <span style={{ fontSize: 19, fontWeight: 800, letterSpacing: '-.7px', color: '#f3f8f7' }}>WalkIn Engine</span>
          </div>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: '#8de5dc', border: '1px solid #2ec4b655', background: '#2ec4b612', borderRadius: 30, padding: '8px 13px', fontSize: 11, textTransform: 'uppercase' as const, letterSpacing: 1.5, fontWeight: 700, marginBottom: 24 }}>
            <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#2ec4b6', boxShadow: '0 0 12px #2ec4b6' }}></span>
            YOUR AI GROWTH TEAM
          </div>

          <h1 style={{ fontSize: 'clamp(42px, 5.3vw, 72px)', lineHeight: 1.02, letterSpacing: -4, margin: '25px 0 18px', color: '#f3f8f7' }}>
            Turn local searches<br />
            <span style={{ background: 'linear-gradient(90deg, #6be5d9, #2ec4b6, #ff9b70)', color: 'transparent', backgroundClip: 'text' }}>into real customers.</span>
          </h1>

          <p style={{ color: '#aab8b8', lineHeight: 1.8, maxWidth: 520, fontSize: 16 }}>
            One intelligent workspace to understand your market, improve your local presence, win customer trust and grow your business — without juggling a dozen tools.
          </p>
        </div>
      </div>

      {/* Right side — register form */}
      <div className="flex-1 flex items-center justify-center" style={{ padding: '28px 5vw' }}>
        <div style={{
          width: '100%', maxWidth: 440,
          border: '1px solid #ffffff18', borderRadius: 24,
          padding: 34,
          background: 'linear-gradient(145deg, #141e21f5, #0d1416f7)',
          boxShadow: '0 28px 90px #0009'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 30 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
              <div style={{
                width: 32, height: 32, borderRadius: 10,
                background: 'linear-gradient(135deg, #43dfd0, #138b82)',
                display: 'grid', placeItems: 'center', color: '#061211', fontSize: 18, fontWeight: 800
              }}>✳</div>
              <span style={{ fontSize: 16, fontWeight: 800, color: '#f3f8f7' }}>WalkIn Engine</span>
            </div>
            <span style={{ fontSize: 10, color: '#829393' }}>◇ Secure access</span>
          </div>

          <h2 style={{ fontSize: 29, letterSpacing: -1.3, margin: '0 0 7px', color: '#f3f8f7' }}>Create your account</h2>
          <p style={{ color: '#91a2a2', fontSize: 13, margin: '0 0 24px', lineHeight: 1.6 }}>Set up your workspace and put your AI growth team to work.</p>

          <button
            onClick={() => setError('Google OAuth needs to be connected. This prototype does not sign you in.')}
            style={{
              width: '100%', height: 45, border: '1px solid #ffffff18', background: '#ffffff08',
              color: '#eef5f4', borderRadius: 10, fontWeight: 650, cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 9, fontSize: 14
            }}
          >
            <span style={{
              fontSize: 18, fontWeight: 900,
              background: 'conic-gradient(#4285f4 0 25%, #34a853 0 50%, #fbbc05 0 75%, #ea4335 0)',
              color: 'transparent', backgroundClip: 'text'
            }}>G</span>
            Continue with Google
          </button>

          <div style={{ display: 'flex', gap: 12, alignItems: 'center', color: '#708080', fontSize: 10, margin: '21px 0' }}>
            <span style={{ flex: 1, height: 1, background: '#ffffff18' }}></span>
            OR CONTINUE WITH EMAIL
            <span style={{ flex: 1, height: 1, background: '#ffffff18' }}></span>
          </div>

          {error && (
            <div style={{ background: '#2ec4b612', color: '#a2e9e2', border: '1px solid #2ec4b655', borderRadius: 9, padding: 11, fontSize: 12, marginBottom: 15 }}>
              {error}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 15 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, color: '#c3d0cf', fontWeight: 650, marginBottom: 8 }}>First name *</label>
              <input
                value={form.firstName}
                onChange={(e) => update('firstName', e.target.value)}
                required
                disabled={loading}
                placeholder="John"
                style={{ width: '100%', height: 46, borderRadius: 9, border: '1px solid #ffffff20', background: '#080e10', color: 'white', padding: '0 13px', outline: 'none', font: 'inherit', fontSize: 13 }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, color: '#c3d0cf', fontWeight: 650, marginBottom: 8 }}>Last name</label>
              <input
                value={form.lastName}
                onChange={(e) => update('lastName', e.target.value)}
                disabled={loading}
                placeholder="Doe"
                style={{ width: '100%', height: 46, borderRadius: 9, border: '1px solid #ffffff20', background: '#080e10', color: 'white', padding: '0 13px', outline: 'none', font: 'inherit', fontSize: 13 }}
              />
            </div>
          </div>

          <div style={{ marginBottom: 15 }}>
            <label style={{ display: 'block', fontSize: 12, color: '#c3d0cf', fontWeight: 650, marginBottom: 8 }}>Work email *</label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => update('email', e.target.value)}
              placeholder="you@business.com"
              required
              disabled={loading}
              style={{ width: '100%', height: 46, borderRadius: 9, border: '1px solid #ffffff20', background: '#080e10', color: 'white', padding: '0 13px', outline: 'none', font: 'inherit', fontSize: 13 }}
            />
          </div>

          <div style={{ marginBottom: 15 }}>
            <label style={{ display: 'block', fontSize: 12, color: '#c3d0cf', fontWeight: 650, marginBottom: 8 }}>Password *</label>
            <div style={{ position: 'relative' }}>
              <input
                type={showPassword ? 'text' : 'password'}
                value={form.password}
                onChange={(e) => update('password', e.target.value)}
                placeholder="Min 8 characters"
                minLength={8}
                required
                disabled={loading}
                style={{ width: '100%', height: 46, borderRadius: 9, border: '1px solid #ffffff20', background: '#080e10', color: 'white', padding: '0 13px', outline: 'none', font: 'inherit', fontSize: 13 }}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                style={{ position: 'absolute', right: 12, top: 14, border: 0, background: 'none', color: '#8da09f', fontSize: 10, cursor: 'pointer', textTransform: 'uppercase' as const }}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          <div style={{ marginBottom: 15 }}>
            <label style={{ display: 'block', fontSize: 12, color: '#c3d0cf', fontWeight: 650, marginBottom: 8 }}>Confirm password *</label>
            <div style={{ position: 'relative' }}>
              <input
                type={showConfirm ? 'text' : 'password'}
                value={form.confirmPassword}
                onChange={(e) => update('confirmPassword', e.target.value)}
                placeholder="Re-enter your password"
                required
                disabled={loading}
                style={{ width: '100%', height: 46, borderRadius: 9, border: '1px solid #ffffff20', background: '#080e10', color: 'white', padding: '0 13px', outline: 'none', font: 'inherit', fontSize: 13 }}
              />
              <button
                type="button"
                onClick={() => setShowConfirm(!showConfirm)}
                style={{ position: 'absolute', right: 12, top: 14, border: 0, background: 'none', color: '#8da09f', fontSize: 10, cursor: 'pointer', textTransform: 'uppercase' as const }}
              >
                {showConfirm ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          <div style={{ marginBottom: 19 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={agreedToTerms}
                onChange={(e) => setAgreedToTerms(e.target.checked)}
                style={{ accentColor: '#2ec4b6' }}
              />
              <span style={{ fontSize: 11, color: '#9aabaa' }}>I agree to Terms &amp; Privacy Policy</span>
            </label>
          </div>

          <button
            type="button"
            onClick={handleRegister}
            disabled={loading}
            style={{
              width: '100%', height: 48, border: 0, borderRadius: 10,
              background: 'linear-gradient(100deg, #36d0c1, #20a99d)',
              color: '#061312', fontWeight: 850, cursor: loading ? 'not-allowed' : 'pointer',
              boxShadow: '0 8px 25px #2ec4b62b', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8
            }}
          >
            {loading && <Loader2 className="animate-spin" style={{ width: 16, height: 16 }} />}
            {loading ? 'Creating your account…' : 'Create my account →'}
          </button>

          <p style={{ textAlign: 'center', color: '#718080', fontSize: 10, lineHeight: 1.7, margin: '18px 0 0' }}>
            Already have an account?{' '}
            <a href="/login" style={{ color: '#70d9cf', textDecoration: 'none' }}>Log in</a>
          </p>
        </div>
      </div>
    </div>
  );
}
