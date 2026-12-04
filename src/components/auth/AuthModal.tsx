import React, { useState, useEffect, useRef } from 'react';
import { X, Lock, Phone, User as UserIcon, RefreshCw, ChevronDown, Search, AlertCircle, Users, Check, Music } from 'lucide-react';
import confetti from 'canvas-confetti';
import { COUNTRY_CODES, CountryCode, validateAndFormatPhoneNumber } from '../../data/countryCodes';
import { api } from '../../services/api';
import { User, CurrencyCode } from '../../types';
import { useLanguage } from '../../i18n/LanguageContext';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (user: User) => void;
  initialMode?: 'login' | 'register';
  initialReferralCode?: string;
  isReferralLocked?: boolean;
  isMandatory?: boolean;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  initialMode = 'register',
  initialReferralCode = '',
  isReferralLocked = false,
  isMandatory = false
}) => {
  const { t } = useLanguage();
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [username, setUsername] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [referralCode, setReferralCode] = useState('');
  
  // Country Code selector - defaults to US (+1) or first country
  const [selectedCountry, setSelectedCountry] = useState<CountryCode>(COUNTRY_CODES[0]);
  const [preferredCurrency, setPreferredCurrency] = useState<CurrencyCode>('USD');
  const [currencyTouched, setCurrencyTouched] = useState(false);
  const [showCountryPicker, setShowCountryPicker] = useState(false);
  const [countrySearch, setCountrySearch] = useState('');

  // Captcha State
  const [captchaCode, setCaptchaCode] = useState('');
  const [captchaInput, setCaptchaInput] = useState('');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Compute locked referral code from props or persistent storage
  const storedLockedRef = (typeof window !== 'undefined' ? localStorage.getItem('jambase_locked_referral') : null) || '';
  const effectiveLockedCode = (initialReferralCode || storedLockedRef || '').trim().toUpperCase();
  const isCodeLocked = Boolean(isReferralLocked || effectiveLockedCode);

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode || 'register');
      setErrorMsg(null);
    }
    if (effectiveLockedCode) {
      setReferralCode(effectiveLockedCode);
    }
  }, [isOpen, initialMode, effectiveLockedCode]);

  // Generate random 4-character alphanumeric captcha
  const generateCaptcha = () => {
    const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setCaptchaCode(code);
    setCaptchaInput('');
  };

  // Draw visual Captcha on canvas
  useEffect(() => {
    if (!canvasRef.current || !captchaCode) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Canvas background
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    grad.addColorStop(0, '#2a0808');
    grad.addColorStop(1, '#1a0f12');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Random background noise lines
    for (let i = 0; i < 4; i++) {
      ctx.strokeStyle = `rgba(229, 169, 60, ${0.15 + Math.random() * 0.25})`;
      ctx.lineWidth = 1 + Math.random();
      ctx.beginPath();
      ctx.moveTo(Math.random() * canvas.width, Math.random() * canvas.height);
      ctx.lineTo(Math.random() * canvas.width, Math.random() * canvas.height);
      ctx.stroke();
    }

    // Random noise dots
    for (let i = 0; i < 30; i++) {
      ctx.fillStyle = `rgba(255, 255, 255, ${0.1 + Math.random() * 0.2})`;
      ctx.beginPath();
      ctx.arc(Math.random() * canvas.width, Math.random() * canvas.height, 1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw characters with distinct rotations and colors
    ctx.font = 'bold 22px "Courier New", monospace';
    ctx.textBaseline = 'middle';

    const colors = ['#EF4444', '#E5A93C', '#F59E0B', '#FCA5A5', '#FDE047'];
    for (let i = 0; i < captchaCode.length; i++) {
      ctx.save();
      const x = 20 + i * 22;
      const y = canvas.height / 2 + (Math.random() * 6 - 3);
      const angle = (Math.random() * 30 - 15) * (Math.PI / 180);
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.fillStyle = colors[i % colors.length];
      ctx.fillText(captchaCode[i], 0, 0);
      ctx.restore();
    }
  }, [captchaCode, mode, isOpen]);

  useEffect(() => {
    if (isOpen) {
      generateCaptcha();
      setErrorMsg(null);
    }
  }, [isOpen, mode]);

  if (!isOpen) return null;

  const cleanSearch = countrySearch.trim().toLowerCase();
  const searchDigits = cleanSearch.replace(/[^0-9]/g, '');
  const filteredCountries = COUNTRY_CODES.filter((c) => {
    if (!cleanSearch) return true;
    const nameMatch = c.name.toLowerCase().includes(cleanSearch);
    const isoMatch = c.code.toLowerCase().includes(cleanSearch);
    const dialMatch = c.dial_code.toLowerCase().includes(cleanSearch);
    const digitsMatch = searchDigits ? c.dial_code.replace(/[^0-9]/g, '').includes(searchDigits) : false;
    return nameMatch || isoMatch || dialMatch || digitsMatch;
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (mode === 'register') {
      if (!username.trim()) {
        setErrorMsg('Please enter a valid username');
        return;
      }
      if (!phone.trim()) {
        setErrorMsg('Please enter your mobile phone number');
        return;
      }

      // Validate phone number using Google libphonenumber standards
      const phoneValidation = validateAndFormatPhoneNumber(phone, selectedCountry.code);
      if (!phoneValidation.isValid) {
        setErrorMsg(phoneValidation.error || `Please enter a valid telephone number for ${selectedCountry.name} (${selectedCountry.dial_code}).`);
        return;
      }

      if (password.length < 6) {
        setErrorMsg('Password must be at least 6 characters long');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Passwords do not match');
        return;
      }
      if (captchaInput.trim().toUpperCase() !== captchaCode) {
        setErrorMsg('Incorrect Captcha code. Please enter the matching 4 characters.');
        generateCaptcha();
        return;
      }

      setLoading(true);
      try {
        const boundReferralCode = (isCodeLocked && effectiveLockedCode)
          ? effectiveLockedCode
          : (referralCode.trim().toUpperCase() || undefined);

        // Submit cleanly parsed dialing code and national phone digits to prevent duplicates
        const res = await api.registerUser({
          username: username.trim(),
          countryCode: phoneValidation.countryCallingCode || selectedCountry.dial_code,
          phone: phoneValidation.nationalNumber || phone.trim(),
          password,
          referralCode: boundReferralCode,
          preferredCurrency
        });

        confetti({ particleCount: 50, spread: 60, origin: { y: 0.6 } });
        onSuccess(res.user);
        onClose();
      } catch (err: any) {
        setErrorMsg(err.message || 'Registration failed');
        generateCaptcha();
      } finally {
        setLoading(false);
      }
    } else {
      // Login
      if (!username.trim() || !password) {
        setErrorMsg('Please enter your username/phone and password');
        return;
      }

      setLoading(true);
      try {
        const res = await api.loginUser({
          username: username.trim(),
          password
        });
        onSuccess(res.user);
        onClose();
      } catch (err: any) {
        setErrorMsg(err.message || 'Login failed');
      } finally {
        setLoading(false);
      }
    }
  };

  return (
    <div className={`fixed inset-0 z-50 flex items-center justify-center ${isMandatory ? 'bg-[#0a0708]' : 'bg-black/85 backdrop-blur-sm'} p-4 animate-in fade-in duration-200`}>
      <div className="w-full max-w-sm max-h-[92vh] rounded-3xl bg-[#160c0e] border border-[#DC2626]/40 overflow-hidden shadow-2xl text-white flex flex-col relative">
        {/* Header */}
        <div className="relative p-5 bg-gradient-to-br from-[#2a0e11] via-[#1a0c0f] to-[#0a0708] border-b border-[#3d181c] shrink-0">
          {!isMandatory && (
            <button
              onClick={onClose}
              className="absolute top-4 right-4 p-1.5 rounded-full bg-black/50 text-neutral-400 hover:text-white"
            >
              <X size={18} />
            </button>
          )}

          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-[#DC2626] to-[#EF4444] text-[#FDE047] flex items-center justify-center font-black shadow-lg shadow-[#DC2626]/30 border border-[#E5A93C]/40">
              <Music size={22} />
            </span>
            <div>
              <h3 className="text-base font-black text-white">
                {mode === 'register' ? t('auth.register', 'Create HBO JAMBASE MUSIC Account') : t('auth.login', 'Account Login')}
              </h3>
              <p className="text-[11px] text-[#E5A93C] font-semibold">
                {mode === 'register' ? 'Official Member Registration' : 'Welcome back to Jambase Music'}
              </p>
            </div>
          </div>

          {/* Mode Switcher Tabs */}
          <div className="grid grid-cols-2 gap-1 mt-4 p-1 rounded-2xl bg-black/60 border border-neutral-800">
            <button
              onClick={() => {
                setMode('register');
                setErrorMsg(null);
              }}
              className={`py-2 rounded-xl text-xs font-black transition-all ${
                mode === 'register' ? 'bg-gradient-to-r from-[#DC2626] to-[#B91C1C] text-white shadow-md shadow-[#DC2626]/30 border border-[#E5A93C]/40' : 'text-neutral-400 hover:text-white'
              }`}
            >
              Register
            </button>
            <button
              onClick={() => {
                setMode('login');
                setErrorMsg(null);
              }}
              className={`py-2 rounded-xl text-xs font-black transition-all ${
                mode === 'login' ? 'bg-gradient-to-r from-[#DC2626] to-[#B91C1C] text-white shadow-md shadow-[#DC2626]/30 border border-[#E5A93C]/40' : 'text-neutral-400 hover:text-white'
              }`}
            >
              Sign In
            </button>
          </div>

          {/* Locked Sponsor Invitation Banner */}
          {mode === 'register' && isCodeLocked && (
            <div className="mt-3.5 p-2.5 rounded-2xl bg-[#DC2626]/10 border border-[#DC2626]/35 flex items-center gap-2.5 animate-in fade-in">
              <div className="w-7 h-7 rounded-xl bg-[#DC2626]/20 text-[#E5A93C] flex items-center justify-center shrink-0">
                <Lock size={14} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-[11px] font-bold text-white flex items-center gap-1.5">
                  <span>Referral Registration</span>
                  <span className="text-[9px] bg-[#E5A93C] text-black font-extrabold px-1.5 py-0.5 rounded font-mono">BOUND</span>
                </div>
                <div className="text-[10px] text-neutral-300 truncate">
                  Inviter Code: <span className="text-[#E5A93C] font-mono font-extrabold">{effectiveLockedCode}</span> (Locked & Bound)
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 overflow-y-auto flex-1 text-xs">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-300 text-xs flex items-center gap-2">
              <AlertCircle size={15} className="shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Username Field */}
          <div>
            <label className="text-[11px] font-semibold text-neutral-300 mb-1 block">
              {t('auth.username', 'Username / Account ID')}
            </label>
            <div className="relative">
              <UserIcon size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-500" />
              <input
                type="text"
                placeholder="e.g. music_investor99"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white font-medium focus:outline-none focus:border-[#E5A93C]"
              />
            </div>
          </div>

          {/* International Country Code & Mobile Phone (Registration Mode) */}
          {mode === 'register' && (
            <div>
              <label className="text-[11px] font-semibold text-neutral-300 mb-1 block">
                {t('auth.countryCode', 'Country Code')} & {t('auth.phone', 'Phone Number')}
              </label>
              <div className="flex gap-2">
                {/* Country Code Trigger */}
                <button
                  type="button"
                  onClick={() => setShowCountryPicker(true)}
                  className="px-3 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white font-bold flex items-center gap-1.5 hover:border-neutral-700 shrink-0"
                >
                  <span className="text-base">{selectedCountry.flag}</span>
                  <span className="text-xs font-mono">{selectedCountry.dial_code}</span>
                  <ChevronDown size={14} className="text-neutral-400" />
                </button>

                {/* Phone Input */}
                <div className="relative flex-1">
                  <Phone size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-500" />
                  <input
                    type="tel"
                    placeholder={t('auth.phone', 'Mobile number')}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white font-medium focus:outline-none focus:border-[#E5A93C]"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Preferred Currency System Selector (Registration Mode - Zero Financial Amounts) */}
          {mode === 'register' && (
            <div>
              <label className="text-[11px] font-semibold text-neutral-300 mb-1 block">
                Primary Account Currency System
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPreferredCurrency('USD');
                    setCurrencyTouched(true);
                  }}
                  className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all ${
                    preferredCurrency === 'USD'
                      ? 'bg-[#DC2626]/20 border-[#E5A93C] text-white'
                      : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white'
                  }`}
                >
                  USD (USDT)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPreferredCurrency('ETB');
                    setCurrencyTouched(true);
                  }}
                  className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all ${
                    preferredCurrency === 'ETB'
                      ? 'bg-emerald-900/30 border-emerald-400 text-emerald-200'
                      : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white'
                  }`}
                >
                  Ethiopian Birr (ETB)
                </button>
              </div>
              <span className="text-[10px] text-neutral-400 mt-1 block">
                Both USD and ETB systems remain strictly independent.
              </span>
            </div>
          )}

          {/* Password Field */}
          <div>
            <label className="text-[11px] font-semibold text-neutral-300 mb-1 block">
              {mode === 'register' ? t('auth.password', 'Create Login Password (Min 6 chars)') : t('auth.password', 'Password')}
            </label>
            <div className="relative">
              <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-500" />
              <input
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white font-medium focus:outline-none focus:border-[#E5A93C]"
              />
            </div>
          </div>

          {/* Confirm Password (Registration Mode) */}
          {mode === 'register' && (
            <div>
              <label className="text-[11px] font-semibold text-neutral-300 mb-1 block">
                {t('auth.confirmPassword', 'Confirm Password')}
              </label>
              <div className="relative">
                <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-500" />
                <input
                  type="password"
                  placeholder="••••••••"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white font-medium focus:outline-none focus:border-[#E5A93C]"
                />
              </div>
            </div>
          )}

          {/* Referral Code (Registration Mode) */}
          {mode === 'register' && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-semibold text-neutral-300 flex items-center gap-1.5">
                  <Users size={12} className="text-[#E5A93C]" />
                  <span>{t('auth.invitationCode', 'Invitation / Referral Code')}</span>
                  {!isCodeLocked && <span className="text-neutral-500 text-[10px] font-normal">(Optional)</span>}
                </label>
                {isCodeLocked && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-[#E5A93C] bg-[#E5A93C]/15 px-2 py-0.5 rounded-md border border-[#E5A93C]/35">
                    <Lock size={10} className="text-[#E5A93C]" /> Locked to Inviter
                  </span>
                )}
              </div>

              <div className="relative">
                <input
                  type="text"
                  placeholder="e.g. JAM888"
                  value={isCodeLocked && effectiveLockedCode ? effectiveLockedCode : referralCode}
                  readOnly={isCodeLocked}
                  disabled={false}
                  onChange={(e) => {
                    if (!isCodeLocked) {
                      setReferralCode(e.target.value.toUpperCase());
                    }
                  }}
                  className={`w-full px-3.5 py-2.5 rounded-xl font-mono font-bold transition-all focus:outline-none ${
                    isCodeLocked
                      ? 'bg-[#1f0e10] border-2 border-[#DC2626]/70 text-[#E5A93C] cursor-not-allowed select-none pr-24 shadow-inner'
                      : 'bg-neutral-900 border border-neutral-800 text-white focus:border-[#E5A93C]'
                  }`}
                />
                {isCodeLocked && (
                  <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1 text-[10px] font-black text-[#E5A93C] bg-black/75 px-2.5 py-1 rounded-lg border border-[#E5A93C]/40">
                    <Lock size={11} />
                    <span>Locked</span>
                  </div>
                )}
              </div>
              {isCodeLocked && (
                <p className="text-[10px] text-[#E5A93C]/90 mt-1 font-medium flex items-center gap-1">
                  <Check size={12} className="shrink-0 text-[#E5A93C]" />
                  Pre-filled & bound from referral link. Assigned directly to inviter's team.
                </p>
              )}
            </div>
          )}

          {/* Dynamic Visual Captcha Code (Registration Mode) */}
          {mode === 'register' && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-semibold text-neutral-300">
                  {t('auth.captcha', 'Security Verification Captcha')}
                </label>
                <span className="text-[10px] text-neutral-500">Case-insensitive</span>
              </div>

              <div className="flex items-center gap-2">
                {/* Visual Canvas Graphics */}
                <div className="relative rounded-xl overflow-hidden border border-neutral-700/80 shrink-0 shadow-inner">
                  <canvas ref={canvasRef} width={110} height={42} className="block" />
                </div>

                {/* Reload Button */}
                <button
                  type="button"
                  onClick={generateCaptcha}
                  className="p-2.5 rounded-xl bg-neutral-900 border border-neutral-800 hover:border-[#DC2626] text-neutral-300 hover:text-[#E5A93C] transition-colors"
                  title="Generate New Captcha"
                >
                  <RefreshCw size={16} />
                </button>

                {/* Input */}
                <input
                  type="text"
                  maxLength={4}
                  placeholder={t('auth.enterCaptcha', 'Code')}
                  value={captchaInput}
                  onChange={(e) => setCaptchaInput(e.target.value)}
                  className="flex-1 px-3 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white font-mono font-black text-center uppercase tracking-widest focus:outline-none focus:border-[#E5A93C]"
                />
              </div>
            </div>
          )}

          {/* Submit Button */}
          <button
            type="submit"
            disabled={loading}
            className="w-full mt-2 py-3 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#B91C1C] hover:from-[#EF4444] hover:to-[#DC2626] text-white font-black text-xs shadow-lg shadow-[#DC2626]/30 transition-transform active:scale-98 border border-[#E5A93C]/40"
          >
            {loading
              ? 'Processing...'
              : mode === 'register'
              ? t('auth.submitRegister', 'Register New Account')
              : t('auth.submitLogin', 'Sign In')}
          </button>
        </form>

        {/* Country Picker Sub-Modal */}
        {showCountryPicker && (
          <div className="absolute inset-0 z-20 bg-[#160c0e] flex flex-col p-4 animate-in slide-in-from-bottom duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-800">
              <h4 className="text-sm font-extrabold text-white">
                {t('auth.countryCode', 'Select Country Calling Code')}
              </h4>
              <button
                onClick={() => setShowCountryPicker(false)}
                className="p-1.5 rounded-full bg-neutral-900 text-neutral-400 hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            {/* Search Input */}
            <div className="my-3 relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" />
              <input
                type="text"
                placeholder={t('auth.searchCountry', 'Search country name or code (+1, +44, +90, etc.)...')}
                value={countrySearch}
                onChange={(e) => setCountrySearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-neutral-900 border border-neutral-800 text-xs text-white focus:outline-none focus:border-[#E5A93C]"
              />
            </div>

            {/* Country List */}
            <div className="flex-1 overflow-y-auto divide-y divide-neutral-900 space-y-0.5">
              {filteredCountries.map((country) => (
                <div
                  key={`${country.code}-${country.dial_code}`}
                  onClick={() => {
                    setSelectedCountry(country);
                    if (!currencyTouched && country.code === 'ET') {
                      setPreferredCurrency('ETB');
                    }
                    setShowCountryPicker(false);
                  }}
                  className={`p-2.5 rounded-xl flex items-center justify-between hover:bg-neutral-900 cursor-pointer ${
                    selectedCountry.code === country.code ? 'bg-[#DC2626]/15 text-[#E5A93C]' : 'text-neutral-200'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="text-xl">{country.flag}</span>
                    <span className="text-xs font-semibold">{country.name}</span>
                  </div>
                  <span className="text-xs font-mono font-bold text-neutral-400">{country.dial_code}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
