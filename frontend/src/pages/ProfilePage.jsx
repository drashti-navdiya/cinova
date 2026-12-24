import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Camera,
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Save,
  Sparkles,
} from 'lucide-react';
import AssetSvgIcon from '../components/AssetSvgIcon';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { formatDateTime, getInitials } from '../utils/format';
import { copyToClipboard } from '../utils/clipboard';
import AvatarPicker from '../components/AvatarPicker';
import LogoutConfirmModal from '../components/LogoutConfirmModal';

function PasswordInput({
  id,
  label,
  value,
  onChange,
  visible,
  onToggleVisible,
  placeholder,
  autoComplete,
  errorText = '',
}) {
  return (
    <div>
      <label
        htmlFor={id}
        className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-cinova-secondary-text"
      >
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          autoComplete={autoComplete}
          className={`w-full rounded-xl border bg-cinova-secondary py-2.5 pl-4 pr-11 text-sm text-cinova-text placeholder:text-cinova-muted transition-colors focus:outline-none ${
            errorText
              ? 'border-cinova-danger-border focus:border-cinova-danger'
              : 'border-cinova-border focus:border-cinova-gold'
          }`}
        />
        <button
          type="button"
          onClick={onToggleVisible}
          aria-label={visible ? `Hide ${label}` : `Show ${label}`}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-cinova-secondary-text transition-colors hover:bg-cinova-elevated hover:text-cinova-text"
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
      {errorText && <p className="mt-1.5 text-xs text-cinova-danger">{errorText}</p>}
    </div>
  );
}

export default function ProfilePage() {
  const { user, updateUser, logout, refreshSessionToken } = useAuth();
  const location = useLocation();

  // Independent Profile Information State
  const [name, setName] = useState(user?.name || '');
  const [username, setUsername] = useState(user?.username || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [avatar, setAvatar] = useState(user?.avatar || '');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [profileStatus, setProfileStatus] = useState('');
  const [profileError, setProfileError] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Completely Separate Change Password State
  const [passwordSectionOpen, setPasswordSectionOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordStatus, setPasswordStatus] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const [copiedId, setCopiedId] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    setName(user?.name || '');
    setUsername(user?.username || '');
    setBio(user?.bio || '');
    setAvatar(user?.avatar || '');
  }, [user?.name, user?.username, user?.bio, user?.avatar]);

  useEffect(() => {
    if (location.hash) {
      const target = document.querySelector(location.hash);
      if (target) {
        setTimeout(() => {
          target.scrollIntoView({ behavior: 'smooth', block: 'center' });
          target.focus?.();
        }, 80);
      }
    }
  }, [location.hash]);

  const closeLogoutModal = useCallback(() => {
    setLogoutModalOpen(false);
  }, []);

  const handleCopyBuddyId = async () => {
    if (!user?.id) return;
    const ok = await copyToClipboard(`#${user.id}`);
    if (ok) {
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    }
  };

  const trimmedName = name.trim();
  const trimmedUsername = username.trim().toLowerCase().replace(/^@+/, '');
  const trimmedBio = bio.trim();
  const isNameEmpty = trimmedName.length === 0;
  const usernameInvalid =
    trimmedUsername.length > 0 && !/^[a-zA-Z0-9_.-]{3,32}$/.test(trimmedUsername);

  const hasProfileChanges = useMemo(() => {
    return (
      trimmedName !== String(user?.name || '').trim() ||
      trimmedUsername !== String(user?.username || '').trim().toLowerCase() ||
      trimmedBio !== String(user?.bio || '').trim() ||
      (avatar || '') !== (user?.avatar || '')
    );
  }, [trimmedName, trimmedUsername, trimmedBio, avatar, user]);

  // Save ONLY profile information — NEVER requires or modifies password!
  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (savingProfile || !hasProfileChanges) return;

    setProfileStatus('');
    setProfileError('');

    if (isNameEmpty) {
      setProfileError('Display name cannot be empty.');
      return;
    }
    if (usernameInvalid) {
      setProfileError(
        'Username must be 3-32 characters and use only letters, numbers, underscores, dots, or hyphens.'
      );
      return;
    }

    setSavingProfile(true);
    try {
      const { data } = await api.put('/auth/profile', {
        name: trimmedName,
        username: trimmedUsername || null,
        bio: trimmedBio || null,
        avatar: avatar || null,
      });
      updateUser(data.user);
      setProfileStatus('Profile updated successfully. Your password was not changed.');
    } catch (err) {
      setProfileError(err.response?.data?.message || 'Failed to update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  // Upload real profile picture file
  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setProfileError('Please choose an image file (JPG, PNG, WebP, or GIF).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setProfileError('Profile picture must be 5 MB or smaller.');
      return;
    }

    setProfileError('');
    setProfileStatus('');
    setUploadingPhoto(true);
    try {
      const formData = new FormData();
      formData.append('avatar', file);
      const { data } = await api.post('/auth/avatar', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      updateUser(data.user);
      setAvatar(data.avatarUrl || data.user?.avatar || '');
      setProfileStatus('Profile picture uploaded successfully!');
    } catch (err) {
      setProfileError(err.response?.data?.message || 'Failed to upload profile picture.');
    } finally {
      setUploadingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Independent Change Password Handler
  const newPasswordTooShort = newPassword.length > 0 && newPassword.length < 8;
  const passwordsMismatch = confirmPassword.length > 0 && newPassword !== confirmPassword;
  const canSubmitPassword =
    Boolean(currentPassword && newPassword && confirmPassword) &&
    !newPasswordTooShort &&
    !passwordsMismatch;

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (savingPassword) return;

    setPasswordStatus('');
    setPasswordError('');

    if (!currentPassword) {
      setPasswordError('Please enter your current password.');
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }

    setSavingPassword(true);
    try {
      const { data } = await api.put('/auth/change-password', {
        currentPassword,
        newPassword,
        confirmPassword,
      });
      if (data?.token) {
        refreshSessionToken?.(data.token);
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowCurrentPassword(false);
      setShowNewPassword(false);
      setShowConfirmPassword(false);
      setPasswordStatus(
        data?.message || 'Password updated successfully! Other devices have been signed out.'
      );
    } catch (err) {
      setPasswordError(err.response?.data?.message || 'Failed to change password.');
    } finally {
      setSavingPassword(false);
    }
  };

  const previewAvatar = avatar || '';
  const previewInitials = getInitials(name || user?.name);

  return (
    <div className="min-h-full overflow-x-clip bg-cinova-bg text-cinova-text">
      <div className="mx-auto max-w-6xl px-4 py-7 sm:px-6">
        {/* Page Header */}
        <header className="mb-7 rounded-2xl border border-cinova-border bg-cinova-card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-cinova-border bg-cinova-elevated px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-cinova-gold-text">
                <AssetSvgIcon name="shield" className="h-3.5 w-3.5 text-cinova-gold-text" />
                Account Identity &amp; Security Center
              </div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-cinova-text sm:text-3xl">
                Identity &amp; <span className="text-cinova-gold-text">Security</span>
              </h1>
              <p className="mt-1 text-sm text-cinova-secondary-text">
                Edit your name, username, bio, or picture anytime — no password required.
              </p>
            </div>
          </div>
        </header>

        <div className="grid gap-6 md:grid-cols-12 md:items-start">
          {/* Profile Summary Card (Left Column) */}
          <aside className="rounded-2xl border border-cinova-border bg-cinova-card p-6 text-center md:col-span-5 lg:col-span-4">
            <div className="relative mx-auto h-28 w-28">
              <div className="flex h-28 w-28 items-center justify-center overflow-hidden rounded-full border-2 border-cinova-gold bg-cinova-elevated text-2xl font-bold text-cinova-text">
                {previewAvatar ? (
                  <img
                    src={previewAvatar}
                    alt={name || user?.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  previewInitials
                )}
              </div>

              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={() => fileInputRef.current?.click()}
                title="Upload profile picture"
                aria-label="Upload profile picture"
                className="absolute bottom-0 right-0 flex h-9 w-9 items-center justify-center rounded-full border-2 border-cinova-card bg-cinova-gold text-cinova-on-gold transition-colors hover:bg-cinova-gold disabled:opacity-60"
              >
                {uploadingPhoto ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Camera className="h-4 w-4" />
                )}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={handlePhotoUpload}
                className="hidden"
              />
            </div>

            <h2 className="font-display mt-4 truncate text-xl font-bold text-cinova-text">
              {user?.name}
            </h2>
            {user?.username && (
              <p className="mt-0.5 text-xs font-semibold text-cinova-gold-text">@{user.username}</p>
            )}
            <p className="mt-0.5 break-all text-xs text-cinova-secondary-text">{user?.email}</p>
            {user?.bio && (
              <p className="mt-2.5 rounded-xl border border-cinova-border-subtle bg-cinova-secondary px-3 py-2 text-xs leading-relaxed text-[#E2E8F0]">
                {user.bio}
              </p>
            )}

            <div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-cinova-border bg-cinova-elevated px-4 py-3 text-left">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-cinova-secondary-text">
                  Your Buddy ID
                </p>
                <p className="font-mono mt-0.5 text-sm font-bold text-cinova-text">#{user?.id}</p>
              </div>
              <button
                type="button"
                onClick={handleCopyBuddyId}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  copiedId
                    ? 'border-cinova-success-border bg-cinova-success-bg text-cinova-success'
                    : 'border-cinova-border bg-cinova-secondary text-cinova-text hover:border-cinova-gold hover:bg-cinova-gold hover:text-cinova-on-gold'
                }`}
              >
                {copiedId ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Copied!
                  </>
                ) : (
                  <>
                    <AssetSvgIcon name="copy" className="h-3.5 w-3.5 text-current" />
                    Copy
                  </>
                )}
              </button>
            </div>

            <div className="mt-3 rounded-xl border border-cinova-border bg-cinova-secondary px-4 py-3 text-left">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-cinova-secondary-text">
                Member Since
              </p>
              <p className="mt-1 text-xs font-semibold text-cinova-text">
                {formatDateTime(user?.created_at)}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setLogoutModalOpen(true)}
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-cinova-border bg-cinova-elevated py-2.5 text-xs font-semibold text-cinova-text transition-colors hover:border-cinova-gold hover:bg-cinova-gold hover:text-cinova-on-gold"
            >
              <AssetSvgIcon name="logout" className="h-3.5 w-3.5 text-current" />
              Sign Out
            </button>
          </aside>

          {/* Right Column: TWO INDEPENDENT FORMS */}
          <div className="space-y-6 md:col-span-7 lg:col-span-8">
            {/* FORM 1: Profile Information (NO password required!) */}
            <form
              onSubmit={handleSaveProfile}
              className="space-y-5 rounded-2xl border border-cinova-border bg-cinova-card p-5 sm:p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cinova-border pb-3.5">
                <div>
                  <h3 className="font-display flex items-center gap-2 text-base font-bold text-cinova-text">
                    <AssetSvgIcon name="personsingle" className="h-4 w-4 text-cinova-gold-text" />
                    Profile Information
                  </h3>
                  <p className="mt-0.5 text-xs text-cinova-secondary-text">
                    Update your display name, username, bio, or avatar without entering your password.
                  </p>
                </div>
                <span className="rounded-full border border-cinova-success-border bg-cinova-success-bg px-2.5 py-0.5 text-[10px] font-semibold text-cinova-success">
                  No password needed
                </span>
              </div>

              {profileStatus && (
                <div
                  role="status"
                  className="flex items-center gap-2.5 rounded-xl border border-cinova-success-border bg-cinova-success-bg p-3.5 text-xs text-cinova-success sm:text-sm"
                >
                  <Check className="h-4 w-4 shrink-0 text-cinova-success" />
                  <span>{profileStatus}</span>
                </div>
              )}

              {profileError && (
                <div
                  role="alert"
                  className="flex items-center gap-2.5 rounded-xl border border-cinova-danger-border bg-cinova-danger-bg p-3.5 text-xs text-cinova-danger sm:text-sm"
                >
                  <AssetSvgIcon name="info" className="h-4 w-4 shrink-0 text-cinova-danger" />
                  <span>{profileError}</span>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label
                      htmlFor="profile-display-name"
                      className="block text-xs font-semibold uppercase tracking-wider text-cinova-secondary-text"
                    >
                      Display Name
                    </label>
                    <span className="font-mono text-[10px] text-cinova-muted">{name.length}/100</span>
                  </div>
                  <input
                    id="profile-display-name"
                    type="text"
                    required
                    maxLength={100}
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (profileError) setProfileError('');
                    }}
                    placeholder="Your full or display name"
                    className={`w-full rounded-xl border bg-cinova-secondary px-4 py-2.5 text-sm text-cinova-text placeholder:text-cinova-muted focus:outline-none ${
                      isNameEmpty
                        ? 'border-cinova-danger-border focus:border-cinova-danger'
                        : 'border-cinova-border focus:border-cinova-gold'
                    }`}
                  />
                </div>

                <div>
                  <label
                    htmlFor="profile-username"
                    className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-cinova-secondary-text"
                  >
                    Username (Optional)
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-cinova-muted">
                      @
                    </span>
                    <input
                      id="profile-username"
                      type="text"
                      maxLength={32}
                      value={username}
                      onChange={(e) => {
                        setUsername(e.target.value.replace(/\s+/g, ''));
                        if (profileError) setProfileError('');
                      }}
                      placeholder="your_username"
                      className={`w-full rounded-xl border bg-cinova-secondary py-2.5 pl-8 pr-4 text-sm text-cinova-text placeholder:text-cinova-muted focus:outline-none ${
                        usernameInvalid
                          ? 'border-cinova-danger-border focus:border-cinova-danger'
                          : 'border-cinova-border focus:border-cinova-gold'
                      }`}
                    />
                  </div>
                  {usernameInvalid && (
                    <p className="mt-1 text-[11px] text-cinova-danger">
                      3–32 chars: letters, numbers, _, ., or -
                    </p>
                  )}
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label
                    htmlFor="profile-bio"
                    className="block text-xs font-semibold uppercase tracking-wider text-cinova-secondary-text"
                  >
                    Bio (Optional)
                  </label>
                  <span className="font-mono text-[10px] text-cinova-muted">{bio.length}/280</span>
                </div>
                <textarea
                  id="profile-bio"
                  rows={2}
                  maxLength={280}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Tell your squad what genres or movies you love..."
                  className="w-full resize-none rounded-xl border border-cinova-border bg-cinova-secondary px-4 py-2.5 text-sm text-cinova-text placeholder:text-cinova-muted focus:border-cinova-gold focus:outline-none"
                />
              </div>

              <div>
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-cinova-secondary-text">
                    <Sparkles className="h-3.5 w-3.5 text-cinova-gold-text" />
                    Profile Avatar
                  </label>
                  <button
                    type="button"
                    disabled={uploadingPhoto}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-cinova-border bg-cinova-elevated px-3 py-1.5 text-xs font-semibold text-cinova-text transition-colors hover:border-cinova-gold hover:bg-cinova-gold hover:text-cinova-on-gold"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    {uploadingPhoto ? 'Uploading...' : 'Upload Photo'}
                  </button>
                </div>
                <AvatarPicker value={avatar} onChange={setAvatar} />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-cinova-border-subtle pt-4">
                <p className="text-xs text-cinova-secondary-text">
                  {hasProfileChanges
                    ? 'You have unsaved profile changes.'
                    : 'Your profile is up to date.'}
                </p>
                <button
                  type="submit"
                  disabled={!hasProfileChanges || savingProfile || isNameEmpty || usernameInvalid}
                  className="btn-primary inline-flex w-full items-center justify-center gap-2 rounded-xl px-6 py-2.5 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                >
                  <Save className="h-4 w-4" />
                  {savingProfile ? 'Saving...' : 'Save Profile'}
                </button>
              </div>
            </form>

            {/* FORM 2: Completely Separate Change Password Section */}
            <section className="overflow-hidden rounded-2xl border border-cinova-border bg-cinova-card">
              <button
                type="button"
                onClick={() => setPasswordSectionOpen((v) => !v)}
                aria-expanded={passwordSectionOpen}
                className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition-colors hover:bg-cinova-elevated sm:px-6"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-cinova-border bg-cinova-elevated text-cinova-gold-text">
                    <Lock className="h-4 w-4" />
                  </span>
                  <div>
                    <h3 className="font-display text-base font-bold text-cinova-text">
                      Change Password
                    </h3>
                    <p className="text-xs text-cinova-secondary-text">
                      Separate security section — only open this if you want to update your password.
                    </p>
                  </div>
                </div>
                <ChevronDown
                  className={`h-5 w-5 shrink-0 text-cinova-secondary-text transition-transform duration-200 ${
                    passwordSectionOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {passwordSectionOpen && (
                <form
                  onSubmit={handleChangePassword}
                  autoComplete="off"
                  className="space-y-4 border-t border-cinova-border-subtle px-5 py-5 sm:px-6"
                >
                  {passwordStatus && (
                    <div
                      role="status"
                      className="flex items-center gap-2.5 rounded-xl border border-cinova-success-border bg-cinova-success-bg p-3.5 text-xs text-cinova-success sm:text-sm"
                    >
                      <Check className="h-4 w-4 shrink-0 text-cinova-success" />
                      <span>{passwordStatus}</span>
                    </div>
                  )}

                  {passwordError && (
                    <div
                      role="alert"
                      className="flex items-center gap-2.5 rounded-xl border border-cinova-danger-border bg-cinova-danger-bg p-3.5 text-xs text-cinova-danger sm:text-sm"
                    >
                      <AssetSvgIcon name="info" className="h-4 w-4 shrink-0 text-cinova-danger" />
                      <span>{passwordError}</span>
                    </div>
                  )}

                  <PasswordInput
                    id="security-current-password"
                    label="Current Password"
                    value={currentPassword}
                    onChange={(e) => {
                      setCurrentPassword(e.target.value);
                      if (passwordError) setPasswordError('');
                    }}
                    visible={showCurrentPassword}
                    onToggleVisible={() => setShowCurrentPassword((v) => !v)}
                    placeholder="Enter your current password"
                    autoComplete="current-password"
                  />

                  <div className="grid gap-4 sm:grid-cols-2">
                    <PasswordInput
                      id="security-new-password"
                      label="New Password"
                      value={newPassword}
                      onChange={(e) => {
                        setNewPassword(e.target.value);
                        if (passwordError) setPasswordError('');
                      }}
                      visible={showNewPassword}
                      onToggleVisible={() => setShowNewPassword((v) => !v)}
                      placeholder="Minimum 8 characters"
                      autoComplete="new-password"
                      errorText={
                        newPasswordTooShort ? 'Password must be at least 8 characters.' : ''
                      }
                    />

                    <PasswordInput
                      id="security-confirm-password"
                      label="Confirm New Password"
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        if (passwordError) setPasswordError('');
                      }}
                      visible={showConfirmPassword}
                      onToggleVisible={() => setShowConfirmPassword((v) => !v)}
                      placeholder="Re-enter new password"
                      autoComplete="new-password"
                      errorText={passwordsMismatch ? 'Passwords do not match.' : ''}
                    />
                  </div>

                  <div className="flex justify-end border-t border-cinova-border-subtle pt-4">
                    <button
                      type="submit"
                      disabled={!canSubmitPassword || savingPassword}
                      className="btn-primary inline-flex w-full items-center justify-center gap-2 rounded-xl px-6 py-2.5 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                    >
                      <Lock className="h-4 w-4" />
                      {savingPassword ? 'Updating...' : 'Update Password'}
                    </button>
                  </div>
                </form>
              )}
            </section>
          </div>
        </div>
      </div>

      <LogoutConfirmModal
        open={logoutModalOpen}
        onCancel={closeLogoutModal}
        onConfirm={logout}
      />
    </div>
  );
}
