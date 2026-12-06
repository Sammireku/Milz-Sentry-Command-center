import React, { useState } from 'react';
import { signInWithPopup, signOut } from 'firebase/auth';
import { Shield, Lock, LogIn, LogOut, Loader2 } from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import { useSentryStore } from '../store/useSentryStore';

export const AuthGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { authReady, sessionUser, authError } = useSentryStore();
  const [signingIn, setSigningIn] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setLocalError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: any) {
      setLocalError(err?.message || 'Google sign-in failed or was cancelled.');
    } finally {
      setSigningIn(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-6">
        <Loader2 className="w-8 h-8 text-sky-400 animate-spin mb-3" />
        <p className="text-sm text-slate-400">Verifying team credentials...</p>
      </div>
    );
  }

  if (!sessionUser) {
    const activeError = localError || authError;
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-xl p-8 space-y-6">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center text-sky-400">
              <Shield size={22} />
            </div>
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-slate-100">Milz Sentry v2</h1>
              <p className="text-xs text-slate-400">Private Situational Awareness Command</p>
            </div>
          </div>

          <div className="border-t border-slate-800 pt-5 space-y-2">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
              <Lock size={14} className="text-amber-400" />
              <span>Invite-Only Team Access</span>
            </div>
            <p className="text-sm text-slate-400 leading-relaxed">
              Sign in with an invited Google account to access real-time multi-domain telemetry, watchlists, and intelligence tools.
            </p>
          </div>

          {activeError && (
            <div className="p-3 rounded-lg bg-rose-950/60 border border-rose-800/70 text-xs text-rose-200 leading-relaxed">
              {activeError}
            </div>
          )}

          <div className="space-y-3">
            <button
              onClick={handleGoogleSignIn}
              disabled={signingIn}
              className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm transition-colors disabled:opacity-60"
            >
              {signingIn ? <Loader2 size={16} className="animate-spin" /> : <LogIn size={16} />}
              <span>{signingIn ? 'Signing in...' : 'Sign in with Google'}</span>
            </button>

            {auth.currentUser && (
              <button
                onClick={() => signOut(auth)}
                className="w-full flex items-center justify-center gap-2 py-2 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs transition-colors"
              >
                <LogOut size={14} />
                <span>Switch Account ({auth.currentUser.email})</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};
