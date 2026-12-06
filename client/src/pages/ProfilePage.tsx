import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ShieldCheck,
  Star,
  MapPin,
  Package,
  Calendar,
  Award
} from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { User, Item, Review } from '../types';
import { VerificationBadge } from '../components/common/VerificationBadge';
import { ItemCard } from '../components/common/ItemCard';

export const ProfilePage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { user: currentUser } = useAuth();

  const [profileUser, setProfileUser] = useState<User | null>(null);
  const [userItems, setUserItems] = useState<Item[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const targetId = id || currentUser?._id;

  useEffect(() => {
    if (!targetId) {
      setProfileUser(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    if (currentUser && String(targetId) === String(currentUser._id)) {
      setProfileUser(currentUser);
      setIsLoading(false);
    } else {
      api.get<{ user: User }>(`/users/${targetId}`)
        .then(res => setProfileUser(res.user || null))
        .catch(() => setProfileUser(null))
        .finally(() => setIsLoading(false));
    }

    api.get<{ items: Item[] }>(`/items?owner=${encodeURIComponent(targetId)}`)
      .then(res => setUserItems(res.items || []))
      .catch(() => setUserItems([]));

    api.get<{ reviews: Review[] }>(`/community/reviews?user=${encodeURIComponent(targetId)}`)
      .then(res => setReviews(res.reviews || []))
      .catch(() => setReviews([]));
  }, [targetId, currentUser]);

  if (isLoading) {
    return (
      <div className="p-8 max-w-5xl mx-auto">
        <div className="h-64 rounded-3xl bg-th-surface animate-pulse border border-th-border" />
      </div>
    );
  }

  if (!profileUser) {
    if (id) {
      return (
        <div className="p-8 max-w-lg mx-auto my-12 text-center bg-th-surface border border-th-border rounded-3xl space-y-5 animate-fadeIn shadow-card">
          <div className="w-16 h-16 rounded-full bg-th-accent-soft text-th-accent-text mx-auto flex items-center justify-center">
            <ShieldCheck size={32} />
          </div>
          <h2 className="font-heading font-extrabold text-2xl text-th-text">User Profile Not Found</h2>
          <p className="text-xs text-th-text-secondary leading-relaxed">
            This member profile does not exist or is no longer available.
          </p>
          <Link
            to="/explore"
            className="inline-block w-full py-3 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white font-bold font-heading text-xs transition-all shadow-sm"
          >
            Back to Explore
          </Link>
        </div>
      );
    }
    return (
      <div className="p-8 max-w-lg mx-auto my-12 text-center bg-th-surface border border-th-border rounded-3xl space-y-5 animate-fadeIn shadow-card">
        <div className="w-16 h-16 rounded-full bg-th-accent-soft text-th-accent-text mx-auto flex items-center justify-center">
          <ShieldCheck size={32} />
        </div>
        <h2 className="font-heading font-extrabold text-2xl text-th-text">Sign In to View Profile</h2>
        <p className="text-xs text-th-text-secondary leading-relaxed">
          Log in to view your NeedLoop profile, listed items, and rental activity.
        </p>
        <Link
          to="/login"
          className="inline-block w-full py-3 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white font-bold font-heading text-xs transition-all shadow-sm"
        >
          Log In
        </Link>
      </div>
    );
  }

  const isSelf = currentUser && String(currentUser._id) === String(profileUser._id);

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto space-y-8 animate-fadeIn">
      {/* Profile Header Card */}
      <div className="relative bg-th-surface border border-th-border rounded-3xl p-6 sm:p-8 overflow-hidden shadow-card">
        <div className="absolute top-0 right-0 w-80 h-80 bg-th-accent/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5">
            <div className="relative shrink-0">
              <img
                src={profileUser.avatar}
                alt={profileUser.name}
                className="w-24 h-24 sm:w-28 sm:h-28 rounded-3xl object-cover border-4 border-th-elevated shadow-lg"
              />
              <div className="absolute -bottom-2 -right-2 p-1.5 bg-th-surface rounded-full border border-th-border text-th-accent-text shadow-sm">
                <ShieldCheck size={18} />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-heading font-extrabold text-2xl sm:text-3xl text-th-text">
                  {profileUser.name}
                </h1>
                <VerificationBadge
                  isVerified={Boolean(profileUser.emailVerified && profileUser.phoneVerified)}
                  type="Verified Email & Phone"
                />
              </div>

              <p className="text-xs text-th-text-secondary flex items-center gap-1.5 flex-wrap">
                <MapPin size={13} className="text-th-accent-text" />
                <span>{profileUser.neighbourhood || 'Kalyan'}</span>
                <span className="text-th-text-muted">·</span>
                <Calendar size={13} />
                <span>
                  {profileUser.createdAt
                    ? `Member since ${new Date(profileUser.createdAt).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}`
                    : 'Active Member'}
                </span>
              </p>

              <p className="text-xs text-th-text-secondary max-w-lg mt-2 leading-relaxed">
                {profileUser.bio || 'Active member on NeedLoop.'}
              </p>
            </div>
          </div>

          {/* Quick Metrics Pillar */}
          <div className="flex items-center gap-4 bg-th-elevated/80 border border-th-border p-4 rounded-2xl self-start md:self-auto">
            <div className="text-center px-3 border-r border-th-border">
              <p className="font-heading font-extrabold text-2xl text-th-accent-text">
                {userItems.length}
              </p>
              <p className="text-[10px] text-th-text-muted uppercase font-mono tracking-wider">
                Items Listed
              </p>
            </div>

            <div className="text-center px-3 border-r border-th-border">
              <p className="font-heading font-extrabold text-2xl text-th-text">
                {profileUser.completedLoopsCount ?? 0}
              </p>
              <p className="text-[10px] text-th-text-muted uppercase font-mono tracking-wider">
                Rentals Done
              </p>
            </div>

            <div className="text-center px-3">
              <p className="font-heading font-extrabold text-2xl text-th-text flex items-center justify-center gap-1">
                <span>{profileUser.rating ?? '—'}</span>
                <Star size={14} className="text-amber-500 fill-amber-500" />
              </p>
              <p className="text-[10px] text-th-text-muted uppercase font-mono tracking-wider">
                Rating
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Account Verification Status (Honest verification state, no fake badges) */}
      <div className="bg-th-surface border border-th-border rounded-3xl p-5 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs shadow-card">
        <div className="p-3.5 rounded-2xl bg-th-elevated/60 border border-th-border space-y-1">
          <span className="text-[10px] font-mono uppercase text-th-text-muted">Email Verification</span>
          <p className={`font-semibold ${profileUser.emailVerified ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-300'}`}>
            {profileUser.emailVerified ? 'Verified' : 'Not Verified'}
          </p>
          <p className="text-[11px] text-th-text-muted">
            {profileUser.emailVerified
              ? 'Email confirmed'
              : 'External email verification provider not configured'}
          </p>
        </div>

        <div className="p-3.5 rounded-2xl bg-th-elevated/60 border border-th-border space-y-1">
          <span className="text-[10px] font-mono uppercase text-th-text-muted">Mobile Verification</span>
          <p className={`font-semibold ${profileUser.phoneVerified ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-300'}`}>
            {profileUser.phoneVerified ? 'Verified' : 'Not Verified'}
          </p>
          <p className="text-[11px] text-th-text-muted">
            {profileUser.phone ? `Mobile: ${profileUser.phone} · ` : ''}
            {profileUser.phoneVerified ? 'SMS confirmed' : 'SMS OTP provider not configured'}
          </p>
        </div>

        <div className="p-3.5 rounded-2xl bg-th-elevated/60 border border-th-border space-y-1">
          <span className="text-[10px] font-mono uppercase text-th-text-muted">Identity / KYC</span>
          <p className="font-semibold text-th-text">Future Extension</p>
          <p className="text-[11px] text-th-text-muted">
            Requires an external KYC verification provider; no ID documents are stored on NeedLoop.
          </p>
        </div>
      </div>

      {/* Profile Content Tabs: Items Listed & Reviews */}
      <div className="space-y-6">
        <div className="flex items-center justify-between border-b border-th-border pb-3">
          <h2 className="font-heading font-bold text-xl text-th-text flex items-center gap-2">
            <Package size={18} className="text-th-accent-text" />
            <span>Items Shared by {profileUser.name} ({userItems.length})</span>
          </h2>

          {isSelf && (
            <Link
              to="/lend"
              className="text-xs font-semibold text-th-accent-text hover:underline flex items-center gap-1"
            >
              <span>+ List new item</span>
            </Link>
          )}
        </div>

        {userItems.length === 0 ? (
          <div className="p-8 text-center bg-th-surface rounded-2xl border border-th-border text-xs text-th-text-muted">
            No active items listed right now.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {userItems.map(item => (
              <ItemCard key={item._id} item={item} />
            ))}
          </div>
        )}
      </div>

      {/* Reviews Received */}
      <div className="space-y-4">
        <h2 className="font-heading font-bold text-xl text-th-text flex items-center gap-2">
          <Award size={18} className="text-th-accent-text" />
          <span>Community Reviews & Trust History</span>
        </h2>

        {reviews.length === 0 ? (
          <div className="p-8 text-center bg-th-surface rounded-2xl border border-th-border text-xs text-th-text-muted">
            No reviews yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {reviews.map((rev) => (
              <div key={rev._id} className="p-5 rounded-2xl bg-th-surface border border-th-border space-y-2 shadow-card">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <img
                      src={rev.authorAvatar}
                      alt={rev.authorName}
                      className="w-7 h-7 rounded-full object-cover border border-th-accent-border"
                    />
                    <div>
                      <span className="text-xs font-bold text-th-text block">{rev.authorName}</span>
                      {(rev.reviewerRole || rev.itemTitle) && (
                        <span className="text-[10px] text-th-text-muted">
                          {rev.reviewerRole === 'renter' ? 'From Renter' : rev.reviewerRole === 'owner' ? 'From Owner' : ''}
                          {rev.reviewerRole && rev.itemTitle ? ' · ' : ''}
                          {rev.itemTitle || ''}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 text-amber-600 dark:text-amber-400 text-xs font-bold">
                    ★ {rev.rating}.0
                  </div>
                </div>
                <p className="text-xs text-th-text-secondary italic leading-relaxed">
                  “{rev.comment}”
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
