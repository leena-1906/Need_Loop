export type UserRole = 'customer' | 'provider' | 'user' | 'delivery_partner' | 'admin';

export interface User {
  _id: string;
  name: string;
  email: string;
  role: UserRole;
  avatar: string;
  bio?: string;
  neighbourhood?: string;
  address?: string;
  phone?: string;
  vehicleType?: string;
  vehicleNumber?: string;
  serviceArea?: string;
  location?: {
    lat: number;
    lng: number;
    address?: string;
  };
  trustScore?: number;
  isVerifiedDemo?: boolean;
  verificationType?: string;
  emailVerified?: boolean;
  phoneVerified?: boolean;
  kycStatus?: string;
  completedLoopsCount?: number;
  itemsSharedCount?: number;
  rating?: number;
  createdAt: string;
  privacyLocationFuzzing?: boolean;
  blockedUsers?: string[];
}

export interface Item {
  _id: string;
  title: string;
  description: string;
  category: string;
  condition: string;
  images: string[];
  rentalPricePerDay: number;
  rentalPricePerHour?: number;
  depositAmount: number;
  deliveryFee: number;
  serviceRadiusKm?: number;
  estimatedValue?: number;
  riskLevel?: 'low' | 'medium' | 'high';
  lateFeePerDay?: number;
  lateFeeGraceHours?: number;
  owner: string;
  ownerName: string;
  ownerAvatar: string;
  ownerTrustScore: number;
  ownerNeighbourhood: string;
  location?: {
    lat?: number;
    lng?: number;
    address?: string;
    neighbourhood?: string;
    city?: string;
    coordinateSource?: string;
  };
  availableWindow: {
    start: string;
    end: string;
  };
  minDurationHours: number;
  maxDurationDays: number;
  pickupInstructions?: string;
  returnInstructions?: string;
  lendingTerms?: string;
  depositRequired?: boolean;
  isPaused?: boolean;
  approximateDistanceKm?: number;
  viewCount?: number;
  loopCount?: number;
  createdAt: string;
}

export type OrderStatus =
  | 'Request Pending'
  | 'Provider Accepted'
  | 'Awaiting Demo Payment'
  | 'Confirmed'
  | 'Delivery Partner Assigned'
  | 'Picked Up'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Return Requested'
  | 'Return Collected'
  | 'Returned'
  | 'Return Confirmed'
  | 'Deposit Refund Pending'
  | 'Deposit Refunded'
  | 'Rejected'
  | 'Cancelled'
  | 'pending'
  | 'approved'
  | 'active'
  | 'returned';

export interface TimelineEvent {
  status: string;
  timestamp: string;
  note?: string;
}

export interface ConditionPhotoEntry {
  url: string;
  uploadedAt: string;
  uploadedBy: string;
  uploaderName?: string;
  note?: string;
}

export interface LateReturnSummary {
  isOverdue: boolean;
  overdueHours: number;
  policyConfigured: boolean;
  lateFeePerDay: number | null;
  graceHours: number | null;
  billableHours: number;
  lateDays: number;
  lateFee: number;
}

export type DisputeStatus = 'Open' | 'Awaiting Response' | 'Under Review' | 'Resolved' | 'Rejected';

export interface DisputeResponseEntry {
  responderId: string;
  responderName: string;
  responderRole: 'owner' | 'renter';
  action: string;
  note: string;
  evidencePhotos?: string[];
  proposedDeduction?: number;
  timestamp: string;
}

export interface DisputeItem {
  _id: string;
  orderId: string;
  itemId: string;
  itemTitle: string;
  ownerId: string;
  ownerName: string;
  renterId: string;
  renterName: string;
  openedBy: string;
  openedByRole: 'owner' | 'renter';
  issueType: string;
  description: string;
  evidencePhotos: string[];
  depositAmount: number;
  proposedDeduction: number;
  agreedDeduction: number | null;
  lastProposedBy: string;
  status: DisputeStatus;
  responses: DisputeResponseEntry[];
  createdAt: string;
  resolvedAt?: string;
  resolutionGuidance?: {
    isUnresolved?: boolean;
    depositLocked?: boolean;
    canCounter?: boolean;
    canAgree?: boolean;
    canWithdrawClaim?: boolean;
    awaitingParty?: string | null;
    depositPolicy?: string;
  };
}

export interface TransactionRecord {
  _id: string;
  orderId: string;
  itemTitle?: string;
  roleInOrder?: 'owner' | 'renter';
  paymentStage?: 'security_deposit' | 'rental_charges' | 'deposit_settlement';
  amount: number;
  rentalFee?: number;
  depositAmount?: number;
  deductionAmount?: number;
  deliveryFee?: number;
  lateFee?: number;
  transactionId: string;
  status: string;
  method?: string;
  createdAt: string;
}

export interface DeliveryPartnerInfo {
  partnerId?: string;
  name: string;
  phone: string;
  vehicleType?: string;
  assignedAt?: string;
}

export interface BorrowRequest {
  _id: string;
  borrower: string;
  borrowerName: string;
  borrowerAvatar: string;
  deliveryAddress?: string;
  customerLocation?: {
    lat: number;
    lng: number;
  };
  lender: string;
  lenderName?: string;
  item: string;
  itemTitle: string;
  itemImage: string;
  category: string;
  startDate: string;
  endDate: string;
  durationHours: number;
  durationDays?: number;
  rentalFee: number;
  depositAmount: number;
  deliveryFee: number;
  totalAmount: number;
  paymentStatus: 'unpaid' | 'deposit_locked' | 'paid' | 'failed' | 'cancelled';
  depositStatus?: 'pending' | 'locked' | 'released';
  rentalPaymentStatus?: 'pending' | 'completed';
  returnStatus?: 'none' | 'requested' | 'collected' | 'handed_to_owner' | 'confirmed';
  rentalPaidAt?: string;
  lateFeePerDay?: number;
  lateFeeGraceHours?: number;
  lateFeePaid?: number;
  lateReturnSummary?: LateReturnSummary;
  deliveryOtp?: string;
  deliveryOtpVerified?: boolean;
  returnOtp?: string;
  returnOtpVerified?: boolean;
  returnOwnerOtp?: string;
  returnOwnerOtpVerified?: boolean;
  ownerPickupLocation?: string;
  conditionPhotos?: {
    before_delivery: ConditionPhotoEntry[];
    delivery_received: ConditionPhotoEntry[];
    return_renter: ConditionPhotoEntry[];
    return_owner: ConditionPhotoEntry[];
  };
  hasActiveDispute?: boolean;
  activeDisputeId?: string;
  disputeStatus?: DisputeStatus;
  agreedDeduction?: number;
  depositDeductionAmount?: number;
  paymentDetails?: {
    transactionId: string;
    paidAt: string;
    method: string;
  };
  purpose: string;
  status: OrderStatus;
  statusKey?: string;
  pickupCode: string;
  returnCode: string;
  pickupInstructions?: string;
  lendingTerms?: string;
  deliveryPartner?: DeliveryPartnerInfo;
  depositRefundStatus?: 'held' | 'pending_approval' | 'refunded' | 'deducted';
  depositRefundedAt?: string;
  depositRefundAmount?: number;
  timeline?: TimelineEvent[];
  confirmedDeliveredAt?: string;
  confirmedReturnedAt?: string;
  createdAt: string;
}

export interface DeliveryPartner {
  _id: string;
  name: string;
  email?: string;
  phone: string;
  vehicleType: string;
  vehicleNumber: string;
  serviceArea?: string;
  createdAt?: string;
  rating?: number;
  status?: 'active' | 'busy' | 'offline';
  completedDeliveries?: number;
}

export interface Conversation {
  _id: string;
  participants: string[];
  participantDetails?: Array<{ id: string; name: string; avatar: string }>;
  itemContext?: {
    id: string;
    title: string;
    image: string;
    category: string;
  };
  lastMessageText: string;
  lastMessageSender: string;
  lastMessageAt: string;
  unreadCount?: Record<string, number>;
}

export interface Message {
  _id: string;
  conversationId: string;
  sender: string;
  senderName: string;
  text: string;
  imageUrl?: string;
  messageType: 'text' | 'image' | 'system';
  readBy: string[];
  createdAt: string;
}

export interface NotificationItem {
  _id: string;
  recipient: string;
  type: string;
  title: string;
  message: string;
  link?: string;
  read: boolean;
  createdAt: string;
}

export interface Review {
  _id: string;
  item: string;
  itemTitle?: string;
  exchangeId: string;
  author: string;
  authorName: string;
  authorAvatar: string;
  reviewerRole?: 'renter' | 'owner';
  recipient: string;
  recipientRole?: 'renter' | 'owner';
  rating: number;
  comment: string;
  createdAt: string;
}

export interface SurveyResponse {
  respondentId: string;
  timestamp: string;
  ageGroup: string;
  role: string;
  buysOccasionalItems: boolean;
  wouldBorrowIfFrictionless: boolean;
  estimatedYearlySpendOnOccasionals: number;
  preferredMaxDistance: string;
  primaryBarrier: string;
  topNeededCategory: string;
  trustRatingScale: number;
  comment: string;
}

export interface ResearchPlatformStats {
  totalRegisteredUsers: number;
  activeItemListings: number;
  totalBorrowRequests: number;
  approvedExchanges: number;
  completedExchanges: number;
  activeLoopsNow: number;
  approvalRatePct: number;
  returnCompletionRatePct: number;
  lendersCount: number;
  borrowersCount: number;
  dualParticipantsPct: number;
  averageBorrowDurationHours: number;
  categoryBreakdown: Array<{ name: string; count: number; percentage: number }>;
  trends: Array<{ month: string; requests: number; completedLoops: number; newUsers: number }>;
}

export interface SurveyAnalytics {
  surveyMeta: {
    title: string;
    collectionMethod: string;
    sampleSize: number;
    dateConducted: string;
    isDemoLabel: string;
    confidenceLevel: string;
  };
  insights: {
    buysOccasionalGoodsPct: number;
    willingnessToBorrowPct: number;
    averageEstimatedAnnualWastePerPerson: string;
    barrierDistribution: Array<{ name: string; count: number; percentage: number }>;
    surveyCategoryRankings: Array<{ category: string; count: number; percentage: number }>;
    recentFeedbackQuotes: Array<{ respondentId: string; role: string; comment: string }>;
  };
}
