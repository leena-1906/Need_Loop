import React from 'react';
import { BorrowingDashboard } from './BorrowingDashboard';

export const LendingDashboard: React.FC = () => {
  return <BorrowingDashboard initialTab="listings" />;
};
