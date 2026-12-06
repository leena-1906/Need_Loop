import React, { useState, useEffect } from 'react';
import {
  Users,
  Sparkles,
  ShieldCheck,
  Award,
  Leaf,
  DollarSign,
  Repeat
} from 'lucide-react';
import { api } from '../services/api';

export const CommunityPage: React.FC = () => {
  const [feedData, setFeedData] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const loadFeed = () => {
    setIsLoading(true);
    setFetchError(null);
    api.get<any>('/community/feed')
      .then(res => setFeedData(res))
      .catch(err => setFetchError(err.message || 'Failed to load community impact feed.'))
      .finally(() => setIsLoading(false));
  };

  useEffect(() => {
    loadFeed();
  }, []);

  if (isLoading) {
    return (
      <div className="p-8 max-w-5xl mx-auto">
        <div className="h-64 rounded-3xl bg-th-surface animate-pulse border border-th-border" />
      </div>
    );
  }

  if (fetchError || !feedData) {
    return (
      <div className="p-8 max-w-lg mx-auto my-12 text-center bg-th-surface border border-th-border rounded-3xl space-y-4 shadow-card">
        <h2 className="font-heading font-bold text-xl text-th-text">Unable to Load Community Feed</h2>
        <p className="text-xs text-th-text-secondary">{fetchError || 'Please try again in a moment.'}</p>
        <button
          type="button"
          onClick={loadFeed}
          className="px-5 py-2.5 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white text-xs font-bold cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const { impact, leaderboard, recentActivity } = feedData;

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto space-y-10 animate-fadeIn">
      {/* Header */}
      <div>
        <span className="text-xs font-mono font-semibold text-th-accent-text uppercase tracking-wider">
          Circular Impact Network
        </span>
        <h1 className="font-heading font-extrabold text-3xl sm:text-4xl text-th-text mt-1">
          Community Activity & Impact
        </h1>
        <p className="text-xs sm:text-sm text-th-text-secondary mt-1 max-w-xl">
          See the collective environmental and economic footprint our community avoids every day by borrowing instead of purchasing.
        </p>
      </div>

      {/* 4 Big Impact Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 sm:p-6 rounded-3xl bg-th-surface border border-th-border space-y-2 relative overflow-hidden shadow-card">
          <div className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/35 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
            <Leaf size={20} />
          </div>
          <p className="font-heading font-extrabold text-2xl sm:text-3xl text-th-text">
            {impact.estimatedCo2SavedKg} kg
          </p>
          <p className="text-xs text-th-text-secondary">CO₂ Footprint Avoided</p>
          <span className="text-[10px] text-emerald-700 dark:text-emerald-400 font-mono font-medium block">
            ~6.4 kg per avoided purchase
          </span>
        </div>

        <div className="p-5 sm:p-6 rounded-3xl bg-th-surface border border-th-border space-y-2 relative overflow-hidden shadow-card">
          <div className="w-10 h-10 rounded-2xl bg-th-accent-soft border border-th-accent-border flex items-center justify-center text-th-accent-text">
            <DollarSign size={20} />
          </div>
          <p className="font-heading font-extrabold text-2xl sm:text-3xl text-th-text">
            ₹{impact.estimatedDollarsSaved}
          </p>
          <p className="text-xs text-th-text-secondary">Community Money Saved</p>
          <span className="text-[10px] text-th-accent-text font-mono font-medium block">
            Avoided retail expenses
          </span>
        </div>

        <div className="p-5 sm:p-6 rounded-3xl bg-th-surface border border-th-border space-y-2 relative overflow-hidden shadow-card">
          <div className="w-10 h-10 rounded-2xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/35 flex items-center justify-center text-amber-700 dark:text-amber-300">
            <Repeat size={20} />
          </div>
          <p className="font-heading font-extrabold text-2xl sm:text-3xl text-th-text">
            {impact.totalLoops}
          </p>
          <p className="text-xs text-th-text-secondary">Completed Loops</p>
          <span className="text-[10px] text-amber-700 dark:text-amber-300 font-mono font-medium block">
            {impact.activeLoopsCount} active right now
          </span>
        </div>

        <div className="p-5 sm:p-6 rounded-3xl bg-th-surface border border-th-border space-y-2 relative overflow-hidden shadow-card">
          <div className="w-10 h-10 rounded-2xl bg-th-elevated border border-th-border flex items-center justify-center text-th-text-secondary">
            <Users size={20} />
          </div>
          <p className="font-heading font-extrabold text-2xl sm:text-3xl text-th-text">
            {impact.verifiedMembersCount}
          </p>
          <p className="text-xs text-th-text-secondary">Verified Sharers</p>
          <span className="text-[10px] text-th-text-muted font-mono font-medium block">
            {impact.activeListingsCount} items available
          </span>
        </div>
      </div>

      {/* Grid: Live Feed on Left & Leaderboard on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Live Activity Feed */}
        <div className="lg:col-span-7 space-y-4">
          <h2 className="font-heading font-bold text-xl text-th-text flex items-center gap-2">
            <Sparkles size={18} className="text-th-accent-text" />
            <span>Live Loop Feed</span>
          </h2>

          <div className="space-y-3">
            {recentActivity.map((act: any) => (
              <div
                key={act.id}
                className="p-4 sm:p-5 rounded-2xl bg-th-surface border border-th-border hover:border-th-accent-border transition-all flex items-start gap-4 shadow-card"
              >
                <img
                  src={act.userAvatar}
                  alt={act.userName}
                  className="w-10 h-10 rounded-xl object-cover border border-th-accent-border shrink-0"
                />
                <div className="flex-grow min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-heading font-bold text-xs sm:text-sm text-th-text truncate">
                      {act.userName}
                    </span>
                    <span className="text-[10px] text-th-text-muted font-mono shrink-0">
                      {act.timeAgo}
                    </span>
                  </div>
                  <p className="text-xs text-th-text-secondary mt-1">
                    {act.action} <strong className="text-th-accent-text">{act.itemTitle}</strong>
                  </p>
                  <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-th-elevated text-[11px] text-th-text-secondary border border-th-border">
                    <span className="text-emerald-600 dark:text-emerald-400 font-bold">✓</span>
                    <span>{act.impactNote}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Top Contributors Leaderboard */}
        <div className="lg:col-span-5 space-y-4">
          <h2 className="font-heading font-bold text-xl text-th-text flex items-center gap-2">
            <Award size={18} className="text-th-accent-text" />
            <span>Top Sharers Leaderboard</span>
          </h2>

          <div className="bg-th-surface border border-th-border rounded-3xl p-5 divide-y divide-th-border shadow-card">
            {leaderboard.map((member: any, rank: number) => (
              <div key={member.id} className="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className={`w-6 text-center font-heading font-extrabold text-sm shrink-0 ${
                    rank === 0 ? 'text-th-accent-text' : rank === 1 ? 'text-th-text-secondary' : 'text-th-text-muted'
                  }`}>
                    #{rank + 1}
                  </span>
                  <img
                    src={member.avatar}
                    alt={member.name}
                    className="w-9 h-9 rounded-full object-cover border border-th-border shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1">
                      <span className="font-heading font-bold text-xs text-th-text truncate max-w-[120px]">
                        {member.name}
                      </span>
                      <ShieldCheck size={12} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                    </div>
                    <span className="text-[10px] text-th-text-muted truncate block">
                      {member.neighbourhood}
                    </span>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <span className="font-heading font-bold text-xs text-th-text block">
                    {member.loopsCount} Exchanges
                  </span>
                  <span className="text-[10px] text-th-accent-text font-mono">
                    Score: {member.trustScore}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
