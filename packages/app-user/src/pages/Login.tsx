import { useState, useRef, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  PiPhoneFill as Phone,
  PiLockFill as Lock,
  PiEnvelopeSimpleFill as Mail,
  PiCaretLeftBold as ArrowLeft,
  PiCheckCircleFill as CheckCircle,
  PiFacebookLogoFill as Facebook,
  PiGoogleLogoFill as Google,
  PiShieldCheckFill as ShieldCheck,
  PiArrowClockwiseFill as RefreshIcon,
  PiPencilSimpleFill as EditIcon,
  PiTrashSimpleBold as TrashIcon,
} from 'react-icons/pi';
import { Button, Input, PhoneInputWithCountry, formatFullPhoneNumber } from '../components/ui';
import { Avatar } from '../components/user';
import { TermsModal } from '../components/TermsModal';
import { useAuthStore, useUIStore } from '../stores';
import { authApi, setPendingReferralCode } from '../api';
import {
  setupRecaptcha,
  clearRecaptcha,
  sendPhoneOtp,
  verifyPhoneOtp,
  signInWithGoogle,
  signInWithFacebook,
  signOutAll,
  handleFirebaseRedirectResult,
  mapFirebaseAuthError,
} from '../lib/firebase';
import { ConfirmationResult } from 'firebase/auth';

type LoginMode = 'social' | 'password';

export const Login = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isAddAccount = searchParams.get('addAccount') === '1';
  const showToast = useUIStore((s) => s.showToast);
  const {
    login,
    loginWithOTP,
    loginWithGoogle,
    loginWithFacebook,
    savedAccounts,
    switchAccount,
    removeSavedAccount,
    isSwitchingAccount,
    isLoading: storeLoading,
    error: storeError,
    clearError,
  } = useAuthStore();

  const recaptchaRef = useRef<HTMLDivElement>(null);
  const verifierRef = useRef<any>(null);
  const confirmationResultRef = useRef<ConfirmationResult | null>(null);
  const otpInputRefs = useRef<(HTMLInputElement | null)[]>([]);

  const [mode, setMode] = useState<LoginMode>('social');
  const [countryCode, setCountryCode] = useState('BD');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [passwordLoginMethod, setPasswordLoginMethod] = useState<'phone' | 'email'>('phone');
  const [password, setPassword] = useState('');
  
  // Terms & Conditions state
  const [agreedToTerms, setAgreedToTerms] = useState(true);
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [pendingSocialAuth, setPendingSocialAuth] = useState<{
    provider: 'Google' | 'Facebook';
    idToken?: string;
    accessToken?: string;
  } | null>(null);

  // OTP Verification state
  const [step, setStep] = useState<'input' | 'otp'>('input');
  const [otpDigits, setOtpDigits] = useState(['', '', '', '', '', '']);
  const [cooldown, setCooldown] = useState(0);
  const [isActionLoading, setIsActionLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  // Cooldown countdown timer
  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (cooldown > 0) {
      timer = setInterval(() => {
        setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [cooldown]);

  // Persist referral code if /login?ref=CODE is visited directly
  useEffect(() => {
    const queryCode =
      searchParams.get('ref') ||
      searchParams.get('referralCode') ||
      searchParams.get('code') ||
      searchParams.get('invite') ||
      searchParams.get('inviter') ||
      searchParams.get('referrer');
    if (queryCode && queryCode.trim()) {
      setPendingReferralCode(queryCode);
    }
  }, [searchParams]);

  // Clean up reCAPTCHA on unmount
  useEffect(() => {
    return () => {
      clearRecaptcha();
    };
  }, []);

  const getFullPhone = () => formatFullPhoneNumber(countryCode, phone.trim());

  // ── Password Login Handler ──────────────────────────────────────────
  const handlePasswordLogin = async () => {
    setLocalError(null);
    clearError();
    const identifier = passwordLoginMethod === 'phone' ? getFullPhone() : email.trim();
    if (passwordLoginMethod === 'phone') {
      if (!phone.trim()) {
        setLocalError('Please enter your mobile phone number');
        return;
      }
    } else {
      if (!email.trim()) {
        setLocalError('Please enter your Gmail or Email address');
        return;
      }
    }
    if (!password) {
      setLocalError('Please enter your password');
      return;
    }

    setIsActionLoading(true);
    try {
      await login(identifier, password);
      showToast('Welcome back!', 'success');
      navigate(isAddAccount ? '/profile' : '/', { replace: true });
    } catch (err: any) {
      setLocalError(err?.response?.data?.error || err?.message || 'Login failed. Please check your credentials.');
    } finally {
      setIsActionLoading(false);
    }
  };

  // ── Firebase Phone OTP Handlers ─────────────────────────────────────
  const handleSendOtp = async () => {
    setLocalError(null);
    clearError();

    const cleanNumber = phone.trim().replace(/\D/g, '');
    if (!cleanNumber || cleanNumber.length < 5) {
      setLocalError('Please enter a valid mobile phone number');
      return;
    }

    setIsActionLoading(true);
    try {
      const fullPhone = getFullPhone();
      
      // Setup Firebase invisible reCAPTCHA
      const verifier = setupRecaptcha('recaptcha-container');
      verifierRef.current = verifier;

      const confirmation = await sendPhoneOtp(fullPhone, verifier);
      confirmationResultRef.current = confirmation;

      setStep('otp');
      setOtpDigits(['', '', '', '', '', '']);
      setCooldown(60);
      showToast(`Verification code sent to ${fullPhone}`, 'info');

      setTimeout(() => {
        otpInputRefs.current[0]?.focus();
      }, 150);
    } catch (err: any) {
      console.error('Firebase Phone Auth OTP send error:', err);
      const friendlyMsg = mapFirebaseAuthError(err);
      setLocalError(friendlyMsg);
      clearRecaptcha();
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (cooldown > 0 || isActionLoading) return;
    await handleSendOtp();
  };

  const handleOtpDigitChange = (index: number, value: string) => {
    // Handle paste of full 6-digit code
    if (value.length > 1) {
      const digits = value.replace(/\D/g, '').slice(0, 6).split('');
      if (digits.length > 0) {
        const newOtp = [...otpDigits];
        digits.forEach((d, i) => {
          if (index + i < 6) newOtp[index + i] = d;
        });
        setOtpDigits(newOtp);
        const nextIdx = Math.min(index + digits.length, 5);
        otpInputRefs.current[nextIdx]?.focus();

        if (newOtp.every((d) => d !== '')) {
          handleVerifyOtp(newOtp.join(''));
        }
      }
      return;
    }

    const digit = value.replace(/\D/g, '');
    const newOtp = [...otpDigits];
    newOtp[index] = digit;
    setOtpDigits(newOtp);

    if (digit && index < 5) {
      otpInputRefs.current[index + 1]?.focus();
    }

    // Auto verify when all 6 digits entered
    if (digit && newOtp.every((d) => d !== '')) {
      handleVerifyOtp(newOtp.join(''));
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    }
  };

  const handleVerifyOtp = async (codeToVerify?: string) => {
    const code = codeToVerify || otpDigits.join('');
    if (code.length !== 6) {
      setLocalError('Please enter the complete 6-digit verification code');
      return;
    }

    setLocalError(null);
    clearError();
    setIsActionLoading(true);

    try {
      const fullPhone = getFullPhone();
      
      // Verify code with Firebase confirmation
      let idToken: string | undefined;
      if (confirmationResultRef.current) {
        const verifyRes = await verifyPhoneOtp(confirmationResultRef.current, code);
        idToken = verifyRes.idToken;
      }

      // Complete login on backend
      await loginWithOTP(fullPhone, code, idToken);
      showToast('Signed in successfully!', 'success');
      navigate(isAddAccount ? '/profile' : '/', { replace: true });
    } catch (err: any) {
      console.error('OTP verification failed:', err);
      const friendlyMsg = mapFirebaseAuthError(err);
      setLocalError(friendlyMsg || 'Invalid verification code. Please check and try again.');
    } finally {
      setIsActionLoading(false);
    }
  };

  // ── Social Login Handlers ───────────────────────────────────────────
  const handleGoogleLogin = async () => {
    setLocalError(null);
    clearError();
    setIsActionLoading(true);
    let capturedIdToken: string | null = null;
    try {
      if (isAddAccount) {
        await signOutAll().catch(() => {});
      }
      const idToken = await signInWithGoogle();
      capturedIdToken = idToken;
      if (!agreedToTerms) {
        setPendingSocialAuth({ provider: 'Google', idToken });
        setShowTermsModal(true);
        return;
      }
      await loginWithGoogle(idToken);
      showToast('Signed in with Google!', 'success');
      navigate(isAddAccount ? '/profile' : '/', { replace: true });
    } catch (err: any) {
      console.error('Google login error:', err);
      const errMsg = err?.response?.data?.error || err?.response?.data?.message || '';
      if (errMsg.toLowerCase().includes('country') && capturedIdToken) {
        setPendingSocialAuth({ provider: 'Google', idToken: capturedIdToken });
        setShowTermsModal(true);
        return;
      }
      if (err?.code !== 'auth/popup-closed-by-user' && !err?.message?.includes('cancelled')) {
        setLocalError(mapFirebaseAuthError(err));
      }
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleFacebookLogin = async () => {
    setLocalError(null);
    clearError();
    setIsActionLoading(true);
    try {
      if (isAddAccount) {
        await signOutAll().catch(() => {});
      }
      const { idToken, accessToken } = await signInWithFacebook();
      if (!agreedToTerms) {
        setPendingSocialAuth({ provider: 'Facebook', idToken, accessToken });
        setShowTermsModal(true);
        return;
      }
      await loginWithFacebook(idToken, accessToken);
      showToast('Signed in with Facebook!', 'success');
      navigate(isAddAccount ? '/profile' : '/', { replace: true });
    } catch (err: any) {
      console.error('Facebook login error:', err);
      const errMsg = err?.response?.data?.error || err?.response?.data?.message || '';
      if (errMsg.toLowerCase().includes('country')) {
        setPendingSocialAuth({ provider: 'Facebook', idToken: (err as any).idToken, accessToken: (err as any).accessToken });
        setShowTermsModal(true);
        return;
      }
      if (err?.code !== 'auth/popup-closed-by-user' && !err?.message?.includes('cancelled')) {
        setLocalError(mapFirebaseAuthError(err));
      }
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleAcceptTermsAndCompleteLogin = async (selectedModalCountry?: string) => {
    setAgreedToTerms(true);
    setShowTermsModal(false);

    if (pendingSocialAuth) {
      setIsActionLoading(true);
      try {
        const countryToUse = (selectedModalCountry || '').trim().toUpperCase();
        if (pendingSocialAuth.provider === 'Google' && pendingSocialAuth.idToken) {
          await loginWithGoogle(pendingSocialAuth.idToken, countryToUse || undefined);
          showToast('Signed in with Google!', 'success');
          navigate(isAddAccount ? '/profile' : '/', { replace: true });
        } else if (pendingSocialAuth.provider === 'Facebook') {
          await loginWithFacebook(pendingSocialAuth.idToken, pendingSocialAuth.accessToken, countryToUse || undefined);
          showToast('Signed in with Facebook!', 'success');
          navigate(isAddAccount ? '/profile' : '/', { replace: true });
        }
      } catch (err: any) {
        console.error('Social login completion error:', err);
        setLocalError(mapFirebaseAuthError(err) || 'Failed to sign in.');
      } finally {
        setIsActionLoading(false);
        setPendingSocialAuth(null);
      }
    }
  };

  const handleCloseTermsModal = () => {
    setShowTermsModal(false);
    if (pendingSocialAuth) {
      setPendingSocialAuth(null);
      setLocalError('You must accept the Terms & Conditions to access or create an account.');
    }
  };

  const displayError = localError || storeError;
  const isLoading = storeLoading || isActionLoading || isSwitchingAccount;

  return (
    <div
      className="min-h-screen flex flex-col relative"
      style={{ backgroundImage: "url('/login-bg.jpg')", backgroundSize: 'cover', backgroundPosition: 'center' }}
    >
      {/* Invisible Firebase Recaptcha Container */}
      <div id="recaptcha-container" ref={recaptchaRef} />

      {/* Top Navigation & Help */}
      {isAddAccount && (
        <button
          type="button"
          onClick={() => navigate(-1)}
          aria-label="Back"
          className="absolute top-9 left-5 w-10 h-10 rounded-full bg-black/35 backdrop-blur-md text-white flex items-center justify-center active:scale-95 transition-transform z-10 border border-white/20"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
      )}
      <div className="absolute top-10 right-6 text-white font-medium text-sm drop-shadow-md z-10">
        <Link to="/help" className="hover:underline">Need help?</Link>
      </div>


      {mode === 'social' ? (
        <div className="mt-auto w-full px-6 sm:px-8 pb-10 flex flex-col items-center max-w-md mx-auto">
          {isAddAccount && (
            <div className="w-full bg-indigo-950/75 border border-indigo-400/40 text-white text-xs font-semibold px-3.5 py-2.5 rounded-2xl mb-4 text-center shadow-lg backdrop-blur-md">
              Adding another account — your current session stays saved
            </div>
          )}

          {!isAddAccount && savedAccounts.length > 0 && (
            <div className="w-full bg-black/45 backdrop-blur-md border border-white/20 rounded-2xl p-3 mb-4 space-y-2 shadow-lg">
              <p className="text-[11px] font-bold uppercase tracking-wider text-white/80 px-1">
                Saved Accounts
              </p>
              <div className="space-y-1.5 max-h-40 overflow-y-auto no-scrollbar">
                {savedAccounts.map((acc) => (
                  <div
                    key={acc.user._id}
                    onClick={async () => {
                      if (isLoading) return;
                      const res = await switchAccount(acc.user._id);
                      if (res.ok) {
                        showToast(`Switched to ${acc.user.nickname}`, 'success');
                        navigate('/', { replace: true });
                      } else {
                        showToast(res.error || 'Could not switch account', 'error');
                      }
                    }}
                    className="flex items-center gap-2.5 p-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/10 cursor-pointer active:scale-[0.99] transition-all"
                  >
                    <Avatar src={acc.user.avatar} nickname={acc.user.nickname} size="sm" />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-white truncate">{acc.user.nickname}</p>
                      <p className="text-[10px] text-white/70 truncate">ID: {acc.user.uid}</p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeSavedAccount(acc.user._id);
                        showToast('Account removed from device', 'info');
                      }}
                      aria-label={`Remove ${acc.user.nickname}`}
                      className="w-7 h-7 rounded-full text-white/70 hover:text-red-300 hover:bg-white/10 flex items-center justify-center transition-colors shrink-0"
                    >
                      <TrashIcon className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {displayError && (
            <div className="w-full bg-red-600/90 text-white text-xs font-semibold p-3 rounded-2xl mb-4 text-center shadow-lg backdrop-blur-md animate-fade-in">
              {displayError}
            </div>
          )}


          {/* Google Login Button */}
          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={isLoading}
            className="w-full bg-white text-black h-14 rounded-full flex items-center justify-center font-bold text-[16px] mb-3.5 gap-3 shadow-lg active:scale-95 transition-all disabled:opacity-60"
          >
            <Google className="w-[22px] h-[22px] text-[#DB4437]" /> Sign in with Google
          </button>

          {/* Facebook Login Button */}
          <button
            type="button"
            onClick={handleFacebookLogin}
            disabled={isLoading}
            className="w-full bg-white text-black h-14 rounded-full flex items-center justify-center font-bold text-[16px] mb-8 gap-3 shadow-lg active:scale-95 transition-all disabled:opacity-60"
          >
            <Facebook className="w-[22px] h-[22px] text-[#1877F2]" /> Sign in with Facebook
          </button>

          <div className="flex items-center justify-center gap-4 mb-5 opacity-80 w-full">
            <div className="h-px flex-1 bg-white/50"></div>
            <span className="text-white text-xs font-medium tracking-wide">Manual & Alternative Login</span>
            <div className="h-px flex-1 bg-white/50"></div>
          </div>

          {/* Manual Method Button */}
          <div className="flex items-center justify-center mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('password');
                clearError();
                setLocalError(null);
              }}
              title="Password Login"
              className="flex items-center justify-center gap-2 px-6 py-2.5 rounded-full border border-white/40 text-white bg-black/30 backdrop-blur-md active:scale-95 transition-all hover:bg-black/40 text-xs font-bold shadow-md"
            >
              <Lock className="w-4 h-4" /> Sign in with Password
            </button>
          </div>

          {/* Sign Up Prompt */}
          <div className="w-full flex flex-col items-center justify-center gap-2 mb-6">
            <Link
              to={isAddAccount ? '/register?addAccount=1' : '/register'}
              className="px-6 py-2.5 rounded-full bg-white/20 hover:bg-white/30 backdrop-blur-md text-white font-bold text-xs flex items-center gap-1.5 active:scale-95 transition-all shadow-md border border-white/30"
            >
              <span>Don't have an account?</span>
              <span className="text-[#FFDD00] underline underline-offset-2">Sign Up</span>
            </Link>
            <Link
              to="/forgot-password"
              className="text-white/80 hover:text-white text-xs font-medium underline underline-offset-2 transition-colors"
            >
              Forgot Password?
            </Link>
          </div>

          {/* Terms Agreement */}
          <div className="flex items-start gap-2.5 px-2">
            <label className="flex items-start gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={agreedToTerms}
                onChange={(e) => {
                  setAgreedToTerms(e.target.checked);
                  if (localError) setLocalError(null);
                }}
                className="mt-0.5 w-4 h-4 rounded border-white/60 text-[#4C3BFF] focus:ring-[#4C3BFF] cursor-pointer accent-[#4C3BFF]"
              />
              <span className="text-white/95 text-[11px] font-medium leading-[1.4] flex-1">
                I have read and agree to the{' '}
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setShowTermsModal(true);
                  }}
                  className="underline underline-offset-2 font-bold hover:text-white"
                >
                  Terms &amp; Conditions
                </button>{' '}
                and{' '}
                <Link
                  to="/privacy"
                  onClick={(e) => e.stopPropagation()}
                  className="underline underline-offset-2 font-bold hover:text-white"
                >
                  Privacy Policy
                </Link>
              </span>
            </label>
          </div>
        </div>
      ) : (
        /* Manual Login Mode Container */
        <div className="flex-1 flex flex-col p-6 bg-white/95 backdrop-blur-md animate-in fade-in slide-in-from-bottom-4 duration-300">
          <div className="flex items-center justify-between mb-6 max-w-sm mx-auto w-full">
            <button
              type="button"
              onClick={() => {
                setMode('social');
                clearError();
                setLocalError(null);
              }}
              className="p-2 -ml-2 text-ink hover:text-ink-muted transition-colors rounded-full"
              aria-label="Back"
            >
              <ArrowLeft className="w-6 h-6" />
            </button>
            <Link to="/register" className="text-sm font-bold text-[#4C3BFF] hover:underline">
              Create Account
            </Link>
          </div>

          <div className="flex-1 flex flex-col justify-center max-w-sm mx-auto w-full pb-16">
            <h1 className="text-2xl font-black mb-1 text-ink">
              Sign In
            </h1>
            <p className="text-xs text-ink-muted mb-6">
              Enter your mobile phone or email and password
            </p>

            {displayError && (
              <div className="bg-red-500/10 border border-red-500/30 text-red-600 text-xs font-semibold p-3 rounded-xl mb-4 animate-fade-in">
                {displayError}
              </div>
            )}

            {/* Mode: Password Login */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handlePasswordLogin();
              }}
              className="space-y-4"
            >
              {/* Switcher: Phone vs Gmail */}
              <div className="flex gap-2 p-1 bg-surface-sunken rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setPasswordLoginMethod('phone');
                    if (localError) setLocalError(null);
                  }}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    passwordLoginMethod === 'phone'
                      ? 'bg-white text-ink shadow-xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Phone Number
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPasswordLoginMethod('email');
                    if (localError) setLocalError(null);
                  }}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    passwordLoginMethod === 'email'
                      ? 'bg-white text-ink shadow-xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Gmail / Email
                </button>
              </div>

              {passwordLoginMethod === 'phone' ? (
                <div>
                  <label className="block text-xs font-bold text-ink-muted uppercase tracking-wider mb-1.5">
                    Mobile Phone Number
                  </label>
                  <PhoneInputWithCountry
                    countryCode={countryCode}
                    onCountryCodeChange={setCountryCode}
                    phone={phone}
                    onPhoneChange={(val) => {
                      setPhone(val);
                      if (localError) setLocalError(null);
                    }}
                    placeholder="e.g. 1712345678"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-bold text-ink-muted uppercase tracking-wider mb-1.5">
                    Gmail / Email Address
                  </label>
                  <Input
                    icon={<Mail className="w-4 h-4 text-ink-muted" />}
                    placeholder="e.g. user@gmail.com"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (localError) setLocalError(null);
                    }}
                    type="email"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-ink-muted uppercase tracking-wider mb-1.5">
                  Password
                </label>
                <Input
                  icon={<Lock className="w-4 h-4 text-ink-muted" />}
                  placeholder="Enter password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (localError) setLocalError(null);
                  }}
                  type="password"
                />
              </div>

              <div className="flex justify-end -mt-1">
                <Link to="/forgot-password" className="text-xs font-semibold text-[#4C3BFF] hover:underline">
                  Forgot Password?
                </Link>
              </div>

              <Button fullWidth onClick={handlePasswordLogin} loading={isLoading}>
                Sign In
              </Button>
            </form>

            {/* Bottom link to Register */}
            <p className="text-center text-xs text-ink-muted mt-8">
              Don't have an account?{' '}
              <Link to="/register" className="text-[#4C3BFF] font-bold hover:underline">
                Sign Up
              </Link>
            </p>
          </div>
        </div>
      )}

      {/* Terms & Conditions Acceptance Modal */}
      <TermsModal
        isOpen={showTermsModal}
        onClose={handleCloseTermsModal}
        onAccept={handleAcceptTermsAndCompleteLogin}
        requireCountry={true}
        actionText={pendingSocialAuth ? `Accept & Sign In with ${pendingSocialAuth.provider}` : 'Accept Terms'}
      />
    </div>
  );
};
