import React, { useEffect, useState } from 'react';
import { AuthUser } from '../types';
import {
  bootstrapSuperAdminAccount,
  checkAuthServerStatus,
  loginWithCredentials,
  StaticBootstrapRequiredError
} from '../utils/authSession';
import { syncWithAppsScript } from '../utils/appsScriptSync';
import { userRecordToSheetPayload } from '../utils/userRegiSheetApi';
import { Eye, EyeOff, Lock, LogIn, TreePine, User } from 'lucide-react';

interface LoginViewProps {
  onLoginSuccess: (user: AuthUser) => void;
  sessionNotice?: string | null;
}

export const LoginView: React.FC<LoginViewProps> = ({ onLoginSuccess, sessionNotice }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(sessionNotice || null);

  // First-run Super Admin bootstrap state (shown if backend or static browser store has zero Super Admin configured)
  const [needsBootstrap, setNeedsBootstrap] = useState(false);
  const [isStaticMode, setIsStaticMode] = useState(false);
  const [bootFullName, setBootFullName] = useState('');

  useEffect(() => {
    let active = true;
    void checkAuthServerStatus().then(status => {
      if (!active) return;
      setIsStaticMode(!status.backendAvailable);
      if (!status.initialized) {
        setNeedsBootstrap(true);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (sessionNotice) {
      setError(sessionNotice);
    }
  }, [sessionNotice]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanUser = username.trim();
    if (!cleanUser || !password) {
      setError('Please enter your username and password.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (needsBootstrap) {
        const result = await bootstrapSuperAdminAccount({
          username: cleanUser,
          password,
          fullName: bootFullName.trim() || `${cleanUser} (Super Admin)`
        });
        if (result.isStaticMode) {
          void syncWithAppsScript({
            action: 'append',
            sheet: 'userRegi',
            record: userRecordToSheetPayload({
              ...result.user,
              canEdit: true,
              canDelete: false
            })
          });
        }
        onLoginSuccess(result.user);
        return;
      }

      const { user } = await loginWithCredentials({
        username: cleanUser,
        password
      });
      onLoginSuccess(user);
    } catch (err: any) {
      if (
        err instanceof StaticBootstrapRequiredError ||
        (err && typeof err === 'object' && err.code === 'STATIC_BOOTSTRAP_REQUIRED')
      ) {
        setNeedsBootstrap(true);
        setIsStaticMode(true);
        setError(
          'No Super Admin account is initialized on this browser yet. Enter your Super Admin username and password below and click Initialize Super Admin.'
        );
      } else {
        setError(err instanceof Error ? err.message : 'Sign-in failed. Please check your credentials.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-4xl bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        {/* Left Structural Brand Panel */}
        <div className="lg:col-span-5 bg-slate-900 text-white p-8 flex flex-col justify-between gap-8">
          <div className="space-y-6">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-blue-600 flex items-center justify-center text-white shrink-0">
                <TreePine className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-base font-bold tracking-tight text-white">G AND G RUBBERS</h1>
                <p className="text-xs text-slate-400">Estate Operations Portal</p>
              </div>
            </div>

            <div className="space-y-2">
              <h2 className="text-xl font-bold tracking-tight text-white">
                {needsBootstrap ? 'Initialize Super Admin' : 'Workspace Sign In'}
              </h2>
              <p className="text-xs leading-relaxed text-slate-300">
                {needsBootstrap
                  ? isStaticMode
                    ? 'First-time setup on static web hosting: create your initial Super Admin credentials in this browser to manage estate operations and user accounts.'
                    : 'Set up the initial Super Admin credentials to secure estate operations and manage user logins.'
                  : 'Sign in with your username and password to access your authorized workspace modules.'}
              </p>
            </div>
          </div>

          <div className="border-t border-slate-800 pt-5">
            <p className="text-xs text-slate-400 leading-relaxed">
              Access permissions and department modules are assigned automatically based on your registered user account.
            </p>
          </div>
        </div>

        {/* Right Sign-In Form */}
        <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-center">
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <h3 className="text-lg font-bold text-slate-900">
                {needsBootstrap ? 'Create Super Admin Account' : 'Sign in to your account'}
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                {needsBootstrap
                  ? 'This one-time setup locks automatically once the Super Admin account is saved.'
                  : 'Enter your username and password to sign in.'}
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="px-3.5 py-2.5 rounded-lg border border-rose-200 bg-rose-50 text-xs font-medium text-rose-800"
              >
                {error}
              </div>
            )}

            {needsBootstrap && (
              <div>
                <label htmlFor="boot-fullname" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Full Name
                </label>
                <input
                  id="boot-fullname"
                  type="text"
                  value={bootFullName}
                  onChange={e => setBootFullName(e.target.value)}
                  placeholder="Estate Super Admin"
                  className="w-full px-3 py-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>
            )}

            <div>
              <label htmlFor="login-username" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Username
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-username"
                  type="text"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={e => setUsername(e.target.value)}
                  placeholder="Enter username"
                  className="w-full pl-9 pr-3 py-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={needsBootstrap ? 'new-password' : 'current-password'}
                  required
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full pl-9 pr-10 py-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(prev => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors"
            >
              <LogIn className="w-4 h-4" />
              <span>
                {isSubmitting
                  ? 'Signing in...'
                  : needsBootstrap
                  ? 'Initialize Super Admin'
                  : 'Sign In'}
              </span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
