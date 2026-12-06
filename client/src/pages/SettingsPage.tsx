import React, { useState } from 'react';
import {
  Shield,
  Bell,
  Lock,
  BookOpen,
  CheckCircle2,
  Save
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { AppearanceSettingsPanel } from '../components/common/AppearanceSettingsPanel';

export const SettingsPage: React.FC = () => {
  const { user, updateProfile } = useAuth();
  const toast = useToast();

  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [neighbourhood, setNeighbourhood] = useState(user?.neighbourhood || '');
  const [locationFuzzing, setLocationFuzzing] = useState(user?.privacyLocationFuzzing ?? true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [emailAlerts, setEmailAlerts] = useState(true);
  const [savedMsg, setSavedMsg] = useState(false);

  React.useEffect(() => {
    if (!user) return;
    setName(user.name || '');
    setPhone(user.phone || '');
    setBio(user.bio || '');
    setNeighbourhood(user.neighbourhood || '');
    setLocationFuzzing(user.privacyLocationFuzzing ?? true);
  }, [user]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await updateProfile({
        name,
        phone,
        bio,
        neighbourhood,
        privacyLocationFuzzing: locationFuzzing
      });
      setSavedMsg(true);
      toast.success('Preferences updated and securely saved!');
      setTimeout(() => setSavedMsg(false), 2500);
    } catch (err: any) {
      toast.error(err.message || 'Error updating settings');
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-4xl mx-auto space-y-8 animate-fadeIn">
      <div>
        <h1 className="font-heading font-extrabold text-3xl sm:text-4xl text-th-text">
          Settings, Appearance & Safety
        </h1>
        <p className="text-xs sm:text-sm text-th-text-muted mt-1">
          Customize your theme, manage profile visibility, location fuzzing, and review community safety rules.
        </p>
      </div>

      {/* Appearance Section (Light / Dark / System + Accent Colors) */}
      <AppearanceSettingsPanel
        onPreferenceChange={() => {
          toast.success('Appearance preferences updated!');
        }}
      />

      {savedMsg && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 dark:bg-emerald-500/15 dark:border-emerald-500/35 dark:text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 size={16} />
          <span>Preferences updated and securely saved!</span>
        </div>
      )}

      {/* Profile Form */}
      <form onSubmit={handleSaveProfile} className="bg-th-surface border border-th-border rounded-3xl p-6 sm:p-8 space-y-6 shadow-card">
        <h2 className="font-heading font-bold text-lg text-th-text flex items-center gap-2">
          <Shield size={18} className="text-th-accent-text" />
          <span>Profile Information</span>
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-th-text-secondary mb-1.5">
              Display Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full p-3 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text placeholder-th-text-muted focus:outline-none focus:border-th-accent"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-th-text-secondary mb-1.5">
              Neighbourhood / Locality
            </label>
            <input
              type="text"
              value={neighbourhood}
              onChange={(e) => setNeighbourhood(e.target.value)}
              placeholder="e.g. Bandra / Thane West"
              className="w-full p-3 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text placeholder-th-text-muted focus:outline-none focus:border-th-accent"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-th-text-secondary mb-1.5">
            Mobile Number (Optional)
          </label>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+91 98..."
            className="w-full p-3 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text placeholder-th-text-muted focus:outline-none focus:border-th-accent"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-th-text-secondary mb-1.5">
            Short Bio
          </label>
          <textarea
            rows={3}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className="w-full p-3 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text placeholder-th-text-muted focus:outline-none focus:border-th-accent resize-none"
          />
        </div>

        {/* Privacy Section */}
        <div className="pt-4 border-t border-th-border space-y-4">
          <h3 className="font-heading font-bold text-sm text-th-text flex items-center gap-2">
            <Lock size={16} className="text-th-accent-text" />
            <span>Privacy & Proximity Shield</span>
          </h3>

          <label className="flex items-start gap-3 p-4 rounded-2xl bg-th-elevated/60 border border-th-border cursor-pointer">
            <input
              type="checkbox"
              checked={locationFuzzing}
              onChange={(e) => setLocationFuzzing(e.target.checked)}
              className="mt-1 w-4 h-4 rounded accent-th-accent"
            />
            <div>
              <span className="text-xs font-bold text-th-text block">
                Automatic Location Fuzzing (Recommended)
              </span>
              <p className="text-[11px] text-th-text-muted mt-0.5 leading-relaxed">
                Offsets your exact home/apartment coordinates by ~500 meters on public search maps. Exact pickup locations are only shared once you confirm a loop.
              </p>
            </div>
          </label>
        </div>

        {/* Notifications Section */}
        <div className="pt-4 border-t border-th-border space-y-4">
          <h3 className="font-heading font-bold text-sm text-th-text flex items-center gap-2">
            <Bell size={16} className="text-rose-500 dark:text-rose-400" />
            <span>Notifications & Calling Sounds</span>
          </h3>

          <div className="space-y-3">
            <label className="flex items-center justify-between p-3.5 rounded-xl bg-th-elevated/60 border border-th-border cursor-pointer text-xs">
              <span className="text-th-text-secondary">Incoming WebRTC Call Ringtone Sounds</span>
              <input
                type="checkbox"
                checked={soundEnabled}
                onChange={(e) => setSoundEnabled(e.target.checked)}
                className="w-4 h-4 rounded accent-th-accent"
              />
            </label>

            <label className="flex items-center justify-between p-3.5 rounded-xl bg-th-elevated/60 border border-th-border cursor-pointer text-xs">
              <span className="text-th-text-secondary">Email Notifications for New Requests</span>
              <input
                type="checkbox"
                checked={emailAlerts}
                onChange={(e) => setEmailAlerts(e.target.checked)}
                className="w-4 h-4 rounded accent-th-accent"
              />
            </label>
          </div>
        </div>

        <button
          type="submit"
          className="px-6 py-3 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white font-heading font-bold text-xs flex items-center gap-2 transition-all shadow-sm cursor-pointer"
        >
          <Save size={16} />
          <span>Save Preferences</span>
        </button>
      </form>

      {/* Safety & Protocol Handbook */}
      <div className="bg-th-surface border border-th-border rounded-3xl p-6 sm:p-8 space-y-4 shadow-card">
        <h2 className="font-heading font-bold text-lg text-th-text flex items-center gap-2">
          <BookOpen size={18} className="text-th-accent-text" />
          <span>NeedLoop Community Safety Handbook</span>
        </h2>

        <div className="space-y-3 text-xs text-th-text-secondary leading-relaxed">
          <div className="p-4 rounded-2xl bg-th-elevated/60 border border-th-border">
            <strong className="text-th-text block mb-1">1. Meeting & OTP Handoffs</strong>
            Always verify pickup and return OTP codes during delivery partner handoffs and inspect item condition before confirming receipt.
          </div>

          <div className="p-4 rounded-2xl bg-th-elevated/60 border border-th-border">
            <strong className="text-th-text block mb-1">2. Item Inspection & WebRTC Pre-Call</strong>
            Use the built-in video call before collecting high-value equipment (e.g. projectors or cameras) to verify battery health and operation.
          </div>

          <div className="p-4 rounded-2xl bg-th-elevated/60 border border-th-border">
            <strong className="text-th-text block mb-1">3. Damaged or Delayed Equipment</strong>
            If an emergency prevents you from returning an item on time, notify the owner immediately via chat to preserve trust and resolve smoothly.
          </div>
        </div>
      </div>
    </div>
  );
};
