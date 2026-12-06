import React, { useState, useEffect } from 'react';
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer
} from 'recharts';
import {
  Lightbulb,
  Info
} from 'lucide-react';
import { api } from '../services/api';
import { useTheme } from '../context/ThemeContext';
import { ResearchPlatformStats, SurveyAnalytics } from '../types';

const ACCENT_HEX_MAP = {
  indigo: '#4F46E5',
  violet: '#7C3AED',
  blue: '#2563EB'
} as const;

export const ResearchPage: React.FC = () => {
  const { resolvedTheme, accentColor } = useTheme();
  const [platformStats, setPlatformStats] = useState<ResearchPlatformStats | null>(null);
  const [surveyData, setSurveyData] = useState<SurveyAnalytics | null>(null);
  const [meta, setMeta] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [selectedView, setSelectedView] = useState<'both' | 'live' | 'survey'>('both');

  const loadResearch = () => {
    setIsLoading(true);
    setFetchError(null);
    Promise.all([
      api.get<{ meta: any; livePlatformStats: ResearchPlatformStats }>('/research/analytics'),
      api.get<SurveyAnalytics>('/research/survey-data')
    ])
      .then(([analyticsRes, surveyRes]) => {
        setMeta(analyticsRes.meta);
        setPlatformStats(analyticsRes.livePlatformStats);
        setSurveyData(surveyRes);
      })
      .catch(err => setFetchError(err.message || 'Unable to load research analytics.'))
      .finally(() => setIsLoading(false));
  };

  useEffect(() => {
    loadResearch();
  }, []);

  if (isLoading) {
    return (
      <div className="p-8 max-w-6xl mx-auto">
        <div className="h-96 rounded-3xl bg-th-surface animate-pulse border border-th-border" />
      </div>
    );
  }

  if (fetchError || !platformStats || !surveyData) {
    return (
      <div className="p-8 max-w-lg mx-auto my-12 text-center bg-th-surface border border-th-border rounded-3xl space-y-4 shadow-card">
        <h2 className="font-heading font-bold text-xl text-th-text">Research Data Unavailable</h2>
        <p className="text-xs text-th-text-secondary">{fetchError || 'Please try reloading analytics.'}</p>
        <button
          type="button"
          onClick={loadResearch}
          className="px-5 py-2.5 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white text-xs font-bold cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const isDark = resolvedTheme === 'dark';
  const primaryHex = ACCENT_HEX_MAP[accentColor];
  const gridStroke = isDark ? '#353358' : '#E2E8F0';
  const axisStroke = isDark ? '#94A3B8' : '#64748B';
  const tooltipStyle = {
    backgroundColor: isDark ? '#181830' : '#FFFFFF',
    borderColor: isDark ? '#4B487A' : '#CBD5E1',
    color: isDark ? '#F8FAFC' : '#0F172A',
    borderRadius: 12,
    fontSize: 12
  };
  const COLORS = [primaryHex, '#10B981', '#F59E0B', '#EC4899', '#06B6D4', '#8B5CF6'];

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-10 animate-fadeIn">
      {/* Header & Academic Study Statement */}
      <div className="bg-th-surface border border-th-border rounded-3xl p-6 sm:p-8 space-y-4 shadow-card">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-th-accent-soft border border-th-accent-border text-xs text-th-accent-text font-mono font-semibold uppercase tracking-wider">
          Academic Research Methodology Project
        </div>
        <h1 className="font-heading font-extrabold text-3xl sm:text-4xl text-th-text">
          Empirical Research & Platform Analytics
        </h1>
        <p className="text-xs sm:text-sm text-th-text-secondary leading-relaxed max-w-3xl">
          <strong className="text-th-text">Central Study Question:</strong> Does convenient, verified, hyper-local temporary borrowing encourage people to borrow rather than purchase occasional-use items?
        </p>

        {/* Hypothesis Callout */}
        <div className="p-4 rounded-2xl bg-th-elevated/70 border border-th-accent-border text-xs text-th-text-secondary space-y-1">
          <div className="flex items-center gap-2 text-th-accent-text font-bold">
            <Lightbulb size={16} />
            <span>Formal Hypothesis (H1)</span>
          </div>
          <p className="leading-relaxed">
            {meta?.hypothesis || 'H1: Providing hyper-local verified inventory with low transaction friction increases willingness to borrow short-term goods by >70% compared to traditional informal asking.'}
          </p>
        </div>

        {/* View Switcher Toggle */}
        <div className="pt-2 flex flex-wrap items-center gap-2">
          <button
            onClick={() => setSelectedView('both')}
            className={`px-4 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              selectedView === 'both'
                ? 'bg-th-accent text-white shadow-sm'
                : 'bg-th-elevated text-th-text-secondary hover:text-th-text'
            }`}
          >
            Combined Analysis
          </button>
          <button
            onClick={() => setSelectedView('live')}
            className={`px-4 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              selectedView === 'live'
                ? 'bg-th-accent text-white shadow-sm'
                : 'bg-th-elevated text-th-text-secondary hover:text-th-text'
            }`}
          >
            Live Platform Operations (Real DB)
          </button>
          <button
            onClick={() => setSelectedView('survey')}
            className={`px-4 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              selectedView === 'survey'
                ? 'bg-th-accent text-white shadow-sm'
                : 'bg-th-elevated text-th-text-secondary hover:text-th-text'
            }`}
          >
            Google Form Survey Dataset (n=215 Demo Data)
          </button>
        </div>
      </div>

      {/* SECTION 1: Live Platform Analytics */}
      {(selectedView === 'both' || selectedView === 'live') && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-mono text-th-accent-text font-semibold uppercase tracking-wider">
                Part A · Real-Time Operational Signals
              </span>
              <h2 className="font-heading font-extrabold text-2xl text-th-text">
                Live Platform Exchange Metrics
              </h2>
            </div>
            <span className="px-3 py-1 rounded-full bg-th-accent-soft border border-th-accent-border text-th-accent-text text-xs font-mono font-medium">
              Live Database Connected
            </span>
          </div>

          {/* Quick Metrics Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="p-4 rounded-2xl bg-th-surface border border-th-border shadow-card">
              <span className="text-[11px] text-th-text-muted block">Registered Users</span>
              <span className="font-heading font-extrabold text-2xl text-th-text">
                {platformStats.totalRegisteredUsers}
              </span>
            </div>
            <div className="p-4 rounded-2xl bg-th-surface border border-th-border shadow-card">
              <span className="text-[11px] text-th-text-muted block">Active Listings</span>
              <span className="font-heading font-extrabold text-2xl text-th-accent-text">
                {platformStats.activeItemListings}
              </span>
            </div>
            <div className="p-4 rounded-2xl bg-th-surface border border-th-border shadow-card">
              <span className="text-[11px] text-th-text-muted block">Borrow Requests</span>
              <span className="font-heading font-extrabold text-2xl text-th-text">
                {platformStats.totalBorrowRequests}
              </span>
            </div>
            <div className="p-4 rounded-2xl bg-th-surface border border-th-border shadow-card">
              <span className="text-[11px] text-th-text-muted block">Approval Rate</span>
              <span className="font-heading font-extrabold text-2xl text-th-text">
                {platformStats.approvalRatePct}%
              </span>
            </div>
            <div className="p-4 rounded-2xl bg-th-surface border border-th-border shadow-card">
              <span className="text-[11px] text-th-text-muted block">Return On-Time</span>
              <span className="font-heading font-extrabold text-2xl text-emerald-700 dark:text-emerald-400">
                {platformStats.returnCompletionRatePct}%
              </span>
            </div>
            <div className="p-4 rounded-2xl bg-th-surface border border-th-border shadow-card">
              <span className="text-[11px] text-th-text-muted block">Avg Duration</span>
              <span className="font-heading font-extrabold text-2xl text-th-text">
                {platformStats.averageBorrowDurationHours}h
              </span>
            </div>
          </div>

          {/* Charts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Trend Chart */}
            <div className="lg:col-span-7 bg-th-surface border border-th-border rounded-3xl p-6 space-y-4 shadow-card">
              <h3 className="font-heading font-bold text-sm text-th-text">
                Monthly Exchange Velocity & Borrower Adoption
              </h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={platformStats.trends}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                    <XAxis dataKey="month" stroke={axisStroke} tick={{ fontSize: 11, fill: axisStroke }} />
                    <YAxis stroke={axisStroke} tick={{ fontSize: 11, fill: axisStroke }} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Line type="monotone" dataKey="requests" stroke="#10B981" strokeWidth={2} name="Borrow Requests" />
                    <Line type="monotone" dataKey="completedLoops" stroke={primaryHex} strokeWidth={2} name="Completed Loops" />
                    <Line type="monotone" dataKey="newUsers" stroke="#F59E0B" strokeWidth={2} name="New Members" />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Category Breakdown Pie */}
            <div className="lg:col-span-5 bg-th-surface border border-th-border rounded-3xl p-6 space-y-4 shadow-card">
              <h3 className="font-heading font-bold text-sm text-th-text">
                Live Inventory Category Breakdown
              </h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={platformStats.categoryBreakdown}
                      cx="50%"
                      cy="50%"
                      innerRadius={44}
                      outerRadius={68}
                      paddingAngle={4}
                      dataKey="count"
                      nameKey="name"
                    >
                      {platformStats.categoryBreakdown.map((_: any, index: number) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: Google Form Survey Dataset */}
      {(selectedView === 'both' || selectedView === 'survey') && (
        <div className="space-y-6 pt-4 border-t border-th-border">
          {/* Explicit Demo Data Research Banner */}
          <div className="p-4 rounded-2xl bg-th-accent-soft border border-th-accent-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-th-accent text-white font-bold shrink-0">
                <Info size={18} />
              </div>
              <div>
                <span className="font-heading font-bold text-sm text-th-text">
                  {surveyData.surveyMeta.isDemoLabel}
                </span>
                <p className="text-xs text-th-text-secondary">
                  Imported questionnaire dataset · Sample size: <strong>N = {surveyData.surveyMeta.sampleSize} respondents</strong> · Conducted {surveyData.surveyMeta.dateConducted}
                </p>
              </div>
            </div>

            <span className="text-[11px] text-th-accent-text font-mono font-semibold self-start sm:self-auto">
              Confidence: {surveyData.surveyMeta.confidenceLevel}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-5 rounded-2xl bg-th-surface border border-th-border shadow-card">
              <span className="text-xs text-th-text-muted block">Purchased Items Rarely Used (&lt;3 times)</span>
              <p className="font-heading font-extrabold text-3xl text-th-accent-text mt-1">
                {surveyData.insights.buysOccasionalGoodsPct}%
              </p>
              <p className="text-[11px] text-th-text-muted mt-1">
                Confirms extensive idle capital tied up in homes and student residences.
              </p>
            </div>

            <div className="p-5 rounded-2xl bg-th-surface border border-th-border shadow-card">
              <span className="text-xs text-th-text-muted block">Willingness to Borrow if Frictionless</span>
              <p className="font-heading font-extrabold text-3xl text-emerald-700 dark:text-emerald-400 mt-1">
                {surveyData.insights.willingnessToBorrowPct}%
              </p>
              <p className="text-[11px] text-th-text-muted mt-1">
                Strong empirical support for H1 hypothesis when verification is provided.
              </p>
            </div>

            <div className="p-5 rounded-2xl bg-th-surface border border-th-border shadow-card">
              <span className="text-xs text-th-text-muted block">Estimated Idle Value / Year</span>
              <p className="font-heading font-extrabold text-2xl text-th-text mt-1">
                {surveyData.insights.averageEstimatedAnnualWastePerPerson}
              </p>
              <p className="text-[11px] text-th-text-muted mt-1">
                Direct economic surplus recoverable through peer-to-peer looping.
              </p>
            </div>
          </div>

          {/* Barrier Analysis Bar Chart */}
          <div className="bg-th-surface border border-th-border rounded-3xl p-6 space-y-4 shadow-card">
            <h3 className="font-heading font-bold text-sm text-th-text">
              Primary Barriers Preventing Borrowing (Survey Responses, n=215)
            </h3>
            <p className="text-xs text-th-text-muted">
              Why people bought rather than borrowed from neighbors prior to NeedLoop:
            </p>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={surveyData.insights.barrierDistribution} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                  <XAxis type="number" stroke={axisStroke} tick={{ fontSize: 11, fill: axisStroke }} unit="%" />
                  <YAxis type="category" dataKey="name" stroke={axisStroke} tick={{ fontSize: 10, fill: axisStroke }} width={112} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="percentage" fill={primaryHex} radius={[0, 8, 8, 0]} name="% of Respondents" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Qualitative Survey Comments Grid */}
          <div className="space-y-3">
            <h3 className="font-heading font-bold text-sm text-th-text">
              Qualitative Participant Feedback Snippets
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {surveyData.insights.recentFeedbackQuotes.map((q: any, idx: number) => (
                <div key={idx} className="p-4 rounded-2xl bg-th-surface border border-th-border text-xs space-y-1.5 shadow-card">
                  <div className="flex items-center justify-between text-th-text-muted font-mono text-[10px]">
                    <span>Respondent #{q.respondentId}</span>
                    <span className="text-th-accent-text font-semibold">{q.role}</span>
                  </div>
                  <p className="text-th-text-secondary italic leading-relaxed">
                    “{q.comment}”
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
