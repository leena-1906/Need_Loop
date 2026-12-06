import React from 'react';
import { ShieldCheck } from 'lucide-react';

interface VerificationBadgeProps {
  isVerified?: boolean;
  type?: string;
  size?: 'sm' | 'md' | 'lg';
}

export const VerificationBadge: React.FC<VerificationBadgeProps> = ({
  isVerified = true,
  type = 'Campus ID Verified (Demo)',
  size = 'md'
}) => {
  if (!isVerified) return null;

  const sizeClasses = {
    sm: 'text-[11px] px-2 py-0.5 gap-1',
    md: 'text-xs px-2.5 py-1 gap-1.5',
    lg: 'text-sm px-3 py-1.5 gap-2'
  };

  const iconSizes = {
    sm: 12,
    md: 14,
    lg: 16
  };

  return (
    <span
      title="Academic Prototype: Verified Demo Persona"
      className={`inline-flex items-center font-medium rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-300 backdrop-blur-sm ${sizeClasses[size]}`}
    >
      <ShieldCheck size={iconSizes[size]} className="shrink-0" />
      <span>{type}</span>
    </span>
  );
};
