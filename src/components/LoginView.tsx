import React, { useCallback, useEffect, useState } from 'react';
import { AuthUser } from '../types';
import {
  bootstrapSuperAdminAccount,
  checkAuthServerStatus,
  getCustomApiBaseUrl,
  loginWithCredentials,
  resetStaticAuthStore,
  setCustomApiBaseUrl,
  StaticBootstrapRequiredError
} from '../utils/authSession';
import { syncWithAppsScript } from '../utils/appsScriptSync';
import { userRecordToSheetPayload } from '../utils/userRegiSheetApi';
import { Eye, EyeOff, Globe, Lock, LogIn, RotateCcw, TreePine, User } from 'lucide-react';

interface LoginViewProps {
  onLoginSuccess: (user: AuthUser) => void;
  sessionNotice?: string | null;
}

export const LoginView: React.FC<LoginViewProps> = ({ onLoginSuccess, sessionNotice }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isCheckingStatus, setIsCheckingStatus] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(sessionNotice || null);
  const [notice, setNotice] = useState<string | null>(null);

  // First-run Super Admin bootstrap state (shown if backend or static browser store has zero Super Admin configured)
  const [needsBootstrap, setNeedsBootstrap] = useState(false);
  const [isStaticMode, setIsStaticMode] = useState(false);
  const [bootFullName, setBootFullName] = useState('');

  // Static mode recovery & optional backend server URL controls
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [serverUrlInput, setServerUrlInput] = useState(() => getCustomApiBaseUrl());
  const [activeServerUrl, setActiveServerUrl] = useState(() => getCustomApiBaseUrl());

  const refreshServerStatus = useCallback(async () => {
    setIsCheckingStatus(true);
    try {
      const status = await checkAuthServerStatus();
      setIsStaticMode(!status.backendAvailable);
      setNeedsBootstrap(!status.initialized);
    } finally {
      setIsCheckingStatus(false);
    }
  }, []);

  useEffect(() => {
    void refreshServerStatus();
  }, [refreshServerStatus]);

  useEffect(() => {
    if (sessionNotice) {
      setError(sessionNotice);
    }
  }, [sessionNotice]);

  const handleResetStaticSetup = () => {
    resetStaticAuthStore();
    setConfirmingReset(false);
    setError(null);
    setNeedsBootstrap(true);
    setIsStaticMode(true);
    setNotice(
      'Local browser setup cleared. Enter your Super Admin username and password below and click Initialize Super Admin.'
    );
  };

  const handleSaveServerUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const saved = setCustomApiBaseUrl(serverUrlInput);
      setActiveServerUrl(saved);
      setServerUrlInput(saved);
      await refreshServerStatus();
      if (saved) {
        setNotice(`Connected API base set to ${saved}.`);
      } else {
        setNotice('Cleared custom backend URL. Using default host mode.');
      }
      setShowServerConfig(false);
    } catch (err: any) {
      setError(err instanceof Error ? err.message : 'Invalid backend server URL.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCheckingStatus) return;
    setError(null);
    setNotice(null);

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
        setNotice(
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
                    ? 'First-time setup on static web hosting: no default password is stored in public app code. Create your Super Admin credentials in this browser to unlock estate operations.'
                    : 'Set up the initial Super Admin credentials to secure estate operations and manage user logins.'
                  : 'Sign in with your username and password to access your authorized workspace modules.'}
              </p>
            </div>
          </div>

          <div className="border-t border-slate-800 pt-5 space-y-2">
            <p className="text-xs text-slate-400 leading-relaxed">
              Access permissions and department modules are assigned automatically based on your registered user account.
            </p>
            {isStaticMode && (
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Static hosting mode stores user credentials securely hashed inside this browser unless connected to a backend server URL.
              </p>
            )}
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

            {notice && (
              <div
                role="status"
                className="px-3.5 py-2.5 rounded-lg border border-blue-200 bg-blue-50 text-xs font-medium text-blue-800"
              >
                {notice}
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="px-3.5 py-2.5 rounded-lg border border-rose-200 bg-rose-50 text-xs font-medium text-rose-800 space-y-1.5"
              >
                <p>{error}</p>
                {isStaticMode && !needsBootstrap && (
                  <p className="text-[11px] text-rose-700">
                    On static web hosting (GitHub Pages), accounts are stored per browser. If you initialized a different password earlier on this browser or need to re-initialize, use{' '}
                    <button
                      type="button"
                      onClick={() => setConfirmingReset(true)}
                      className="underline font-semibold hover:text-rose-900"
                    >
                      Reset Local Browser Setup
                    </button>{' '}
                    below, or connect your backend server URL.
                  </p>
                )}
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
              disabled={isSubmitting || isCheckingStatus}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors"
            >
              <LogIn className="w-4 h-4" />
              <span>
                {isCheckingStatus
                  ? 'Checking connection...'
                  : isSubmitting
                  ? 'Signing in...'
                  : needsBootstrap
                  ? 'Initialize Super Admin'
                  : 'Sign In'}
              </span>
            </button>
          </form>

          {(isStaticMode || activeServerUrl) && !isCheckingStatus && (
            <div className="mt-5 pt-4 border-t border-slate-100 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                {isStaticMode && !needsBootstrap && !confirmingReset && (
                  <button
                    type="button"
                    onClick={() => setConfirmingReset(true)}
                    className="inline-flex items-center gap-1.5 text-slate-600 hover:text-slate-900 font-medium"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset Local Browser Setup
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowServerConfig(prev => !prev)}
                  className="inline-flex items-center gap-1.5 text-slate-600 hover:text-slate-900 font-medium ml-auto"
                >
                  <Globe className="w-3.5 h-3.5" />
                  {activeServerUrl ? 'Backend URL Connected' : 'Connect Backend Server'}
                </button>
              </div>

              {confirmingReset && isStaticMode && (
                <div className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-xs text-amber-900 space-y-2">
                  <p className="font-medium">
                    Clear static login credentials stored in this browser and re-initialize Super Admin?
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleResetStaticSetup}
                      className="px-3 py-1.5 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold"
                    >
                      Confirm Reset
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmingReset(false)}
                      className="px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-medium"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {showServerConfig && (
                <form
                  onSubmit={handleSaveServerUrl}
                  className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-2"
                >
                  <label htmlFor="backend-url-input" className="block text-[11px] font-semibold text-slate-700">
                    Backend Server URL (optional)
                  </label>
                  <p className="text-[11px] text-slate-500">
                    Leave empty for browser-local mode, or paste your hosted server URL to sign in with server accounts.
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      id="backend-url-input"
                      type="url"
                      value={serverUrlInput}
                      onChange={e => setServerUrlInput(e.target.value)}
                      placeholder="https://your-backend-server.run.app"
                      className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold"
                    >
                      Save
                    </button>
                    {activeServerUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setServerUrlInput('');
                          setCustomApiBaseUrl('');
                          setActiveServerUrl('');
                          void refreshServerStatus();
                        }}
                        className="px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-medium"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

