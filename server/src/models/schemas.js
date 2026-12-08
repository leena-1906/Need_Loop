import mongoose from 'mongoose';
import { v4 as uuidv4 } from 'uuid';

const { Schema } = mongoose;

const SHARED_SCHEMA_OPTIONS = {
  strict: false,
  minimize: false,
  versionKey: false,
  timestamps: false
};

function createBaseSchema(definition, collectionName) {
  return new Schema(
    {
      _id: { type: String, default: () => uuidv4() },
      ...definition,
      createdAt: { type: String },
      updatedAt: { type: String }
    },
    {
      ...SHARED_SCHEMA_OPTIONS,
      collection: collectionName
    }
  );
}

// 1. User (Unified Standard User account)
const userSchema = createBaseSchema(
  {
    name: { type: String, trim: true },
    email: { type: String, lowercase: true, trim: true },
    password: { type: String },
    role: { type: String, default: 'customer' },
    avatar: { type: String },
    bio: { type: String },
    neighbourhood: { type: String },
    address: { type: String },
    phone: { type: String },
    location: { type: Schema.Types.Mixed },
    privacyLocationFuzzing: { type: Boolean, default: true },
    blockedUsers: { type: [String], default: [] },
    trustScore: { type: Number, default: 85 },
    isVerifiedDemo: { type: Boolean, default: false },
    emailVerified: { type: Boolean, default: false },
    phoneVerified: { type: Boolean, default: false },
    kycStatus: { type: String, default: 'not_configured' },
    verificationType: { type: String, default: null },
    completedLoopsCount: { type: Number, default: 0 },
    itemsSharedCount: { type: Number, default: 0 },
    rating: { type: Number, default: 5.0 }
  },
  'users'
);
userSchema.index({ email: 1 }, { unique: true, sparse: true });

// 2. Item
const itemSchema = createBaseSchema(
  {
    title: { type: String },
    description: { type: String },
    category: { type: String },
    condition: { type: String },
    images: { type: [String], default: [] },
    rentalPricePerDay: { type: Number },
    rentalPricePerHour: { type: Number },
    depositAmount: { type: Number, default: 0 },
    deliveryFee: { type: Number, default: 0 },
    estimatedValue: { type: Number },
    riskLevel: { type: String },
    lateFeePerDay: { type: Number },
    lateFeeGraceHours: { type: Number },
    serviceRadiusKm: { type: Number },
    minDurationHours: { type: Number },
    maxDurationDays: { type: Number },
    owner: { type: String, index: true },
    ownerName: { type: String },
    ownerAvatar: { type: String },
    ownerTrustScore: { type: Number },
    ownerNeighbourhood: { type: String },
    location: { type: Schema.Types.Mixed },
    pickupInstructions: { type: String },
    returnInstructions: { type: String },
    lendingTerms: { type: String },
    availableWindow: { type: Schema.Types.Mixed },
    depositRequired: { type: Boolean, default: true },
    isPaused: { type: Boolean, default: false },
    viewCount: { type: Number, default: 0 },
    loopCount: { type: Number, default: 0 }
  },
  'items'
);
itemSchema.index({ category: 1, isPaused: 1 });

// 3. BorrowRequest
const borrowRequestSchema = createBaseSchema(
  {
    borrower: { type: String, index: true },
    borrowerName: { type: String },
    borrowerAvatar: { type: String },
    deliveryAddress: { type: String },
    customerLocation: { type: Schema.Types.Mixed },
    lender: { type: String, index: true },
    lenderName: { type: String },
    item: { type: String, index: true },
    itemTitle: { type: String },
    itemImage: { type: String },
    category: { type: String },
    startDate: { type: String },
    endDate: { type: String },
    durationHours: { type: Number },
    durationDays: { type: Number },
    rentalFee: { type: Number },
    depositAmount: { type: Number },
    deliveryFee: { type: Number },
    totalAmount: { type: Number },
    paymentStatus: { type: String },
    depositStatus: { type: String },
    rentalPaymentStatus: { type: String },
    returnStatus: { type: String },
    depositRefundStatus: { type: String },
    purpose: { type: String },
    status: { type: String, index: true },
    statusKey: { type: String },
    pickupCode: { type: String },
    returnCode: { type: String },
    pickupInstructions: { type: String },
    ownerPickupLocation: { type: String },
    lendingTerms: { type: String },
    lateFeePerDay: { type: Number },
    lateFeeGraceHours: { type: Number },
    lateFeePaid: { type: Number },
    deliveryOtp: { type: String },
    deliveryOtpVerified: { type: Boolean },
    deliveryOtpVerifiedAt: { type: String },
    returnOtp: { type: String },
    returnOtpVerified: { type: Boolean },
    returnOtpVerifiedAt: { type: String },
    returnOwnerOtp: { type: String },
    returnOwnerOtpVerified: { type: Boolean },
    returnOwnerOtpVerifiedAt: { type: String },
    otpVerificationGuard: { type: Schema.Types.Mixed },
    deliveryPartner: { type: Schema.Types.Mixed },
    conditionPhotos: { type: Schema.Types.Mixed },
    paymentDetails: { type: Schema.Types.Mixed },
    rentalPaymentDetails: { type: Schema.Types.Mixed },
    depositSettlementDetails: { type: Schema.Types.Mixed },
    hasActiveDispute: { type: Boolean, default: false },
    activeDisputeId: { type: String },
    disputeStatus: { type: String },
    agreedDeduction: { type: Number },
    depositRefundAmount: { type: Number },
    depositDeductionAmount: { type: Number },
    timeline: { type: [Schema.Types.Mixed], default: [] },
    depositLockedAt: { type: String },
    confirmedDeliveredAt: { type: String },
    returnRequestedAt: { type: String },
    returnCollectedAt: { type: String },
    returnedToOwnerAt: { type: String },
    confirmedReturnedAt: { type: String },
    returnConfirmedBy: { type: String },
    rentalPaidAt: { type: String },
    depositRefundedAt: { type: String },
    depositReleasedBy: { type: String }
  },
  'borrow_requests'
);
borrowRequestSchema.index({ borrower: 1, createdAt: -1 });
borrowRequestSchema.index({ lender: 1, createdAt: -1 });
borrowRequestSchema.index({ item: 1, status: 1 });
// Enforce at most 1 active delivery/return-in-transit task per assigned non-empty Delivery Partner
borrowRequestSchema.index(
  { 'deliveryPartner.partnerId': 1 },
  {
    unique: true,
    partialFilterExpression: {
      'deliveryPartner.partnerId': { $type: 'string', $gt: '' },
      status: { $in: ['Delivery Partner Assigned', 'Picked Up', 'Out for Delivery', 'Return Collected'] }
    }
  }
);

// 4. Conversation
const conversationSchema = createBaseSchema(
  {
    participants: { type: [String], default: [], index: true },
    participantDetails: { type: [Schema.Types.Mixed], default: [] },
    itemContext: { type: Schema.Types.Mixed },
    lastMessageText: { type: String },
    lastMessageSender: { type: String },
    lastMessageAt: { type: String },
    unreadCount: { type: Schema.Types.Mixed, default: {} }
  },
  'conversations'
);

// 5. Message
const messageSchema = createBaseSchema(
  {
    conversationId: { type: String, index: true },
    sender: { type: String },
    senderName: { type: String },
    text: { type: String },
    imageUrl: { type: String, default: null },
    messageType: { type: String, default: 'text' },
    readBy: { type: [String], default: [] }
  },
  'messages'
);
messageSchema.index({ conversationId: 1, createdAt: 1 });

// 6. Notification
const notificationSchema = createBaseSchema(
  {
    recipient: { type: String, index: true },
    type: { type: String },
    title: { type: String },
    message: { type: String },
    link: { type: String },
    read: { type: Boolean, default: false }
  },
  'notifications'
);
notificationSchema.index({ recipient: 1, read: 1, createdAt: -1 });

// 7. Review
const reviewSchema = createBaseSchema(
  {
    item: { type: String },
    itemTitle: { type: String },
    exchangeId: { type: String },
    author: { type: String },
    authorName: { type: String },
    authorAvatar: { type: String },
    reviewerRole: { type: String },
    recipient: { type: String, index: true },
    recipientRole: { type: String },
    rating: { type: Number },
    comment: { type: String }
  },
  'reviews'
);
reviewSchema.index({ exchangeId: 1, author: 1, reviewerRole: 1 }, { unique: true });

// 8. Report
const reportSchema = createBaseSchema(
  {
    reporter: { type: String },
    reportedUser: { type: String },
    conversationId: { type: String },
    reason: { type: String },
    details: { type: String },
    status: { type: String, default: 'open' }
  },
  'reports'
);

// 9. CallLog
const callLogSchema = createBaseSchema(
  {
    caller: { type: String, index: true },
    callerName: { type: String },
    recipient: { type: String, index: true },
    callType: { type: String },
    status: { type: String },
    durationSeconds: { type: Number },
    startedAt: { type: String },
    endedAt: { type: String }
  },
  'call_logs'
);

// 10. SurveyResponse (Academic study records preserved intact)
const surveyResponseSchema = createBaseSchema(
  {
    respondentId: { type: String },
    timestamp: { type: String },
    ageGroup: { type: String },
    role: { type: String },
    buysOccasionalItems: { type: Boolean },
    wouldBorrowIfFrictionless: { type: Boolean },
    estimatedYearlySpendOnOccasionals: { type: Number },
    preferredMaxDistance: { type: String },
    primaryBarrier: { type: String },
    topNeededCategory: { type: String },
    trustRatingScale: { type: Number },
    comment: { type: String }
  },
  'survey_responses'
);

// 11. DeliveryPartner (Legacy collection preserved for compatibility)
const deliveryPartnerSchema = createBaseSchema(
  {
    name: { type: String },
    phone: { type: String },
    vehicleType: { type: String },
    vehicleNumber: { type: String },
    rating: { type: Number },
    status: { type: String },
    completedDeliveries: { type: Number }
  },
  'delivery_partners'
);

// 12. DeliveryAccount
const deliveryAccountSchema = createBaseSchema(
  {
    name: { type: String, trim: true },
    email: { type: String, lowercase: true, trim: true },
    password: { type: String },
    phone: { type: String },
    vehicleType: { type: String },
    vehicleNumber: { type: String },
    serviceArea: { type: String },
    role: { type: String, default: 'delivery_partner' },
    status: { type: String, default: 'active' },
    completedDeliveries: { type: Number, default: 0 },
    approvalStatus: { type: String }
  },
  'delivery_accounts'
);
deliveryAccountSchema.index({ email: 1 }, { unique: true, sparse: true });

// 13. Checkout
const checkoutSchema = createBaseSchema(
  {
    orderId: { type: String, index: true },
    customerId: { type: String, index: true },
    paymentStage: { type: String },
    amount: { type: Number },
    rentalFee: { type: Number },
    depositAmount: { type: Number },
    deliveryFee: { type: Number },
    lateFee: { type: Number },
    deductionAmount: { type: Number },
    transactionId: { type: String },
    status: { type: String },
    method: { type: String },
    note: { type: String }
  },
  'checkouts'
);
// Enforce at most one paid/settled ledger record per order and payment stage
checkoutSchema.index(
  { orderId: 1, paymentStage: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ['paid', 'settled'] }
    }
  }
);

// 14. Dispute
const disputeSchema = createBaseSchema(
  {
    orderId: { type: String },
    itemId: { type: String },
    itemTitle: { type: String },
    ownerId: { type: String, index: true },
    ownerName: { type: String },
    renterId: { type: String, index: true },
    renterName: { type: String },
    openedBy: { type: String },
    openedByRole: { type: String },
    issueType: { type: String },
    description: { type: String },
    evidencePhotos: { type: [String], default: [] },
    depositAmount: { type: Number },
    proposedDeduction: { type: Number },
    agreedDeduction: { type: Number, default: null },
    lastProposedBy: { type: String },
    disagreementCount: { type: Number, default: 0 },
    status: { type: String },
    escalatedAt: { type: String },
    resolvedAt: { type: String },
    responses: { type: [Schema.Types.Mixed], default: [] }
  },
  'disputes'
);
disputeSchema.index(
  { orderId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ['Open', 'Awaiting Response', 'Under Review'] }
    }
  }
);

function getOrCompileModel(modelName, schema) {
  return mongoose.models[modelName] || mongoose.model(modelName, schema);
}

export function getMongooseModels() {
  return {
    User: getOrCompileModel('User', userSchema),
    Item: getOrCompileModel('Item', itemSchema),
    BorrowRequest: getOrCompileModel('BorrowRequest', borrowRequestSchema),
    Conversation: getOrCompileModel('Conversation', conversationSchema),
    Message: getOrCompileModel('Message', messageSchema),
    Notification: getOrCompileModel('Notification', notificationSchema),
    Review: getOrCompileModel('Review', reviewSchema),
    Report: getOrCompileModel('Report', reportSchema),
    CallLog: getOrCompileModel('CallLog', callLogSchema),
    SurveyResponse: getOrCompileModel('SurveyResponse', surveyResponseSchema),
    DeliveryPartner: getOrCompileModel('DeliveryPartner', deliveryPartnerSchema),
    DeliveryAccount: getOrCompileModel('DeliveryAccount', deliveryAccountSchema),
    Checkout: getOrCompileModel('Checkout', checkoutSchema),
    Dispute: getOrCompileModel('Dispute', disputeSchema)
  };
}
