import express from 'express';
import crypto from 'node:crypto';
import { models } from '../db.js';
import { authMiddleware, isStandardUserRole, requireRole, STANDARD_USER_ROLES } from '../auth.js';
import { sendServerError } from '../utils/httpError.js';

const router = express.Router();

const CONFLICTING_RESERVATION_STATUSES = [
  'Provider Accepted',
  'Awaiting Demo Payment',
  'Confirmed',
  'Delivery Partner Assigned',
  'Picked Up',
  'Out for Delivery',
  'Delivered',
  'Return Requested',
  'Return Collected',
  'Returned',
  'approved',
  'active'
];

const CONFIRMED_RESERVATION_STATUSES = [
  'Confirmed',
  'Delivery Partner Assigned',
  'Picked Up',
  'Out for Delivery',
  'Delivered',
  'Return Requested',
  'Return Collected',
  'Returned',
  'approved',
  'active'
];

function generateSecureOtp(excludeOtp = '') {
  let otp;
  do {
    otp = String(crypto.randomInt(100000, 1000000));
  } while (excludeOtp && otp === String(excludeOtp));
  return otp;
}

function validateBookingDates(startDate, endDate, options = {}) {
  const { requireFutureStart = false, requireFutureEnd = false, item = null } = options;
  const startMs = new Date(startDate).getTime();
  const endMs = new Date(endDate).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) {
    return { valid: false, error: 'Invalid booking start or end date.' };
  }
  if (startMs >= endMs) {
    return { valid: false, error: 'Return time must be after the start time.' };
  }
  const nowMs = Date.now();
  if (requireFutureStart && startMs < nowMs - 5 * 60 * 1000) {
    return { valid: false, error: 'Booking start time cannot be in the past.' };
  }
  if (requireFutureEnd && endMs <= nowMs) {
    return { valid: false, error: 'Booking return time must be in the future.' };
  }
  if (item) {
    const durationHours = (endMs - startMs) / (1000 * 60 * 60);
    const minHours = Number(item.minDurationHours);
    if (Number.isFinite(minHours) && minHours > 0 && durationHours < minHours) {
      return {
        valid: false,
        error: `Minimum rental duration for this item is ${minHours} hour${minHours === 1 ? '' : 's'}.`
      };
    }
    const maxDays = Number(item.maxDurationDays);
    if (Number.isFinite(maxDays) && maxDays > 0 && durationHours > maxDays * 24) {
      return {
        valid: false,
        error: `Maximum rental duration for this item is ${maxDays} day${maxDays === 1 ? '' : 's'}.`
      };
    }
  }
  return { valid: true, startMs, endMs };
}

// Helper to generate readable secure loop passcodes
function generateLoopCode() {
  const digits = crypto.randomInt(1000, 10000);
  return `LOOP-${digits}`;
}

// Check date overlap
function hasDateConflict(startA, endA, startB, endB) {
  const a1 = new Date(startA).getTime();
  const a2 = new Date(endA).getTime();
  const b1 = new Date(startB).getTime();
  const b2 = new Date(endB).getTime();
  if (!Number.isFinite(a1) || !Number.isFinite(a2) || !Number.isFinite(b1) || !Number.isFinite(b2)) {
    return false;
  }
  return Math.max(a1, b1) < Math.min(a2, b2);
}

// Shared idempotent Checkout ledger helper with compensating BorrowRequest rollback on ledger write failure
async function findCompletedCheckoutLedger(orderId, paymentStage) {
  return models.Checkout.findOne({
    orderId,
    paymentStage,
    status: { $in: ['paid', 'settled'] }
  });
}

async function createCheckoutLedgerIdempotent(ledgerPayload) {
  const existing = await findCompletedCheckoutLedger(ledgerPayload.orderId, ledgerPayload.paymentStage);
  if (existing) {
    return { ledger: existing, created: false };
  }
  try {
    const ledger = await models.Checkout.create(ledgerPayload);
    return { ledger, created: true };
  } catch (err) {
    if (err?.code === 11000) {
      const concurrent = await findCompletedCheckoutLedger(ledgerPayload.orderId, ledgerPayload.paymentStage);
      return { ledger: concurrent, created: false };
    }
    throw err;
  }
}

async function recordCheckoutOrRollback({ orderId, ledgerPayload, rollbackFilter, rollbackUpdate }) {
  try {
    return await createCheckoutLedgerIdempotent(ledgerPayload);
  } catch (ledgerErr) {
    try {
      await models.BorrowRequest.findOneAndUpdate(rollbackFilter, rollbackUpdate);
    } catch (rollbackErr) {
      console.error(
        `[requests:compensating-rollback:${ledgerPayload.paymentStage}]`,
        rollbackErr?.message || rollbackErr
      );
    }
    throw ledgerErr;
  }
}

// Compute overdue status & configurable late return charges (never invents fees or grace periods)
export function calculateLateReturnSummary(order, referenceTime = new Date()) {
  const endMs = order?.endDate ? new Date(order.endDate).getTime() : NaN;
  const activeOrReturned = [
    'Delivered',
    'active',
    'Return Requested',
    'Return Collected',
    'Returned',
    'Return Confirmed',
    'Deposit Refund Pending',
    'Deposit Refunded'
  ].includes(order?.status);

  const rawFeePerDay = Number(order?.lateFeePerDay);
  const policyConfigured = Number.isFinite(rawFeePerDay) && rawFeePerDay > 0;
  const rawGraceHours = Number(order?.lateFeeGraceHours);
  const graceHours = Number.isFinite(rawGraceHours) && rawGraceHours > 0 ? rawGraceHours : 0;

  if (!activeOrReturned || !Number.isFinite(endMs)) {
    return {
      isOverdue: false,
      overdueHours: 0,
      policyConfigured,
      lateFeePerDay: policyConfigured ? rawFeePerDay : null,
      graceHours: policyConfigured ? graceHours : null,
      billableHours: 0,
      lateDays: 0,
      lateFee: 0
    };
  }

  const compareTarget = order.confirmedReturnedAt || referenceTime;
  const actualMs = new Date(compareTarget).getTime();
  if (!Number.isFinite(actualMs) || actualMs <= endMs) {
    return {
      isOverdue: false,
      overdueHours: 0,
      policyConfigured,
      lateFeePerDay: policyConfigured ? rawFeePerDay : null,
      graceHours: policyConfigured ? graceHours : null,
      billableHours: 0,
      lateDays: 0,
      lateFee: 0
    };
  }

  const overdueHours = Math.ceil((actualMs - endMs) / (1000 * 60 * 60));
  if (!policyConfigured) {
    return {
      isOverdue: true,
      overdueHours,
      policyConfigured: false,
      lateFeePerDay: null,
      graceHours: null,
      billableHours: 0,
      lateDays: 0,
      lateFee: 0
    };
  }

  const billableHours = Math.max(0, overdueHours - graceHours);
  const lateDays = billableHours > 0 ? Math.ceil(billableHours / 24) : 0;
  const lateFee = lateDays * rawFeePerDay;

  return {
    isOverdue: true,
    overdueHours,
    policyConfigured: true,
    lateFeePerDay: rawFeePerDay,
    graceHours,
    billableHours,
    lateDays,
    lateFee
  };
}

// Calculate validated rental pricing on backend
export function calculateRentalPricing(item, startDate, endDate) {
  const start = new Date(startDate);
  const end = new Date(endDate);
  const durationHours = Math.max(1, Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60)));
  const durationDays = Math.ceil(durationHours / 24);

  let rentalFee = 0;
  if (durationHours < 24) {
    const hasHourlyRate =
      item.rentalPricePerHour !== undefined &&
      item.rentalPricePerHour !== null &&
      item.rentalPricePerHour !== '' &&
      Number.isFinite(Number(item.rentalPricePerHour));
    const hourlyRate = hasHourlyRate
      ? Number(item.rentalPricePerHour)
      : Math.max(0, Math.round((item.rentalPricePerDay || 0) / 4));
    rentalFee = durationHours * hourlyRate;
  } else {
    rentalFee = durationDays * (item.rentalPricePerDay || 0);
  }

  const depositAmount = Number.isFinite(Number(item.depositAmount)) ? Number(item.depositAmount) : 0;
  const deliveryFee = Number.isFinite(Number(item.deliveryFee)) ? Number(item.deliveryFee) : 0;
  const totalAmount = rentalFee + depositAmount + deliveryFee;

  return {
    durationHours,
    durationDays,
    rentalFee,
    depositAmount,
    deliveryFee,
    totalAmount
  };
}

// Preview pricing calculation endpoint
router.post('/calculate-price', async (req, res) => {
  try {
    const { itemId, startDate, endDate } = req.body;
    if (!itemId || !startDate || !endDate) {
      return res.status(400).json({ error: 'Item ID, start date, and end date are required.' });
    }

    const dateCheck = validateBookingDates(startDate, endDate);
    if (!dateCheck.valid) {
      return res.status(400).json({ error: dateCheck.error });
    }

    const item = await models.Item.findById(itemId);
    if (!item) {
      return res.status(404).json({ error: 'Item not found.' });
    }

    const itemDateCheck = validateBookingDates(startDate, endDate, { item });
    if (!itemDateCheck.valid) {
      return res.status(400).json({ error: itemDateCheck.error });
    }

    const pricing = calculateRentalPricing(item, startDate, endDate);
    res.json(pricing);
  } catch (err) {
    return sendServerError(res, 'requests:calculate-price', err, 'Price calculation failed.');
  }
});

// Create new rental request (Standard users only)
router.post('/', authMiddleware, requireRole(STANDARD_USER_ROLES), async (req, res) => {
  try {
    const { itemId, startDate, endDate, purpose, deliveryAddress, customerLocation } = req.body || {};

    if (!itemId || !startDate || !endDate) {
      return res.status(400).json({ error: 'Item ID, start date, and end date are required.' });
    }

    const dateCheck = validateBookingDates(startDate, endDate, { requireFutureStart: true });
    if (!dateCheck.valid) {
      return res.status(400).json({ error: dateCheck.error });
    }

    const createOutcome = await models.BorrowRequest.runExclusive(async () => {
      const item = await models.Item.findById(itemId);
      if (!item) {
        return { status: 404, body: { error: 'Item not found.' } };
      }

      const itemDurationCheck = validateBookingDates(startDate, endDate, { requireFutureStart: true, item });
      if (!itemDurationCheck.valid) {
        return { status: 400, body: { error: itemDurationCheck.error } };
      }

      if (item.isPaused) {
        return {
          status: 400,
          body: { error: 'This item is temporarily paused and unavailable for rental.' }
        };
      }

      if (String(item.owner) === String(req.user._id)) {
        return { status: 400, body: { error: 'You cannot rent your own item.' } };
      }

      const ownerAccount = await models.User.findById(item.owner);
      const borrowerBlocked = Array.isArray(req.user.blockedUsers) && req.user.blockedUsers.map(String).includes(String(item.owner));
      const ownerBlocked = Array.isArray(ownerAccount?.blockedUsers) && ownerAccount.blockedUsers.map(String).includes(String(req.user._id));
      if (borrowerBlocked || ownerBlocked) {
        return { status: 403, body: { error: 'Rental requests are disabled because one account has blocked the other.' } };
      }

      // Conflict Check: Prevent conflicting approved or active reservations for the same item and time window
      const existingApproved = await models.BorrowRequest.find({
        item: itemId,
        status: { $in: CONFLICTING_RESERVATION_STATUSES }
      });

      const isConflicting = existingApproved.some(r =>
        hasDateConflict(startDate, endDate, r.startDate, r.endDate)
      );

      if (isConflicting) {
        return {
          status: 409,
          body: {
            error: 'This item is already reserved or in an active rental loop for the requested time window. Please select alternate dates.'
          }
        };
      }

      // Backend-calculated validated pricing
      const pricing = calculateRentalPricing(item, startDate, endDate);
      const now = new Date().toISOString();
      const resolvedLocation = customerLocation || req.user.location;
      const newRequest = await models.BorrowRequest.create({
        borrower: req.user._id,
        borrowerName: req.user.name,
        borrowerAvatar: req.user.avatar,
        deliveryAddress: (deliveryAddress && deliveryAddress.trim()) || req.user.address || req.user.neighbourhood || '',
        ...(resolvedLocation ? { customerLocation: resolvedLocation } : {}),
        lender: item.owner,
        lenderName: item.ownerName,
        item: item._id,
        itemTitle: item.title,
        itemImage: item.images && item.images.length > 0 ? item.images[0] : '',
        category: item.category,
        startDate,
        endDate,
        durationHours: pricing.durationHours,
        durationDays: pricing.durationDays,
        rentalFee: pricing.rentalFee,
        depositAmount: pricing.depositAmount,
        deliveryFee: pricing.deliveryFee,
        totalAmount: pricing.totalAmount,
        paymentStatus: 'unpaid',
        depositStatus: 'pending',
        rentalPaymentStatus: 'pending',
        returnStatus: 'none',
        purpose: purpose || '',
        status: 'Request Pending',
        statusKey: 'request_pending',
        pickupCode: generateLoopCode(),
        returnCode: generateLoopCode(),
        pickupInstructions: item.pickupInstructions,
        ...(item.location?.address || item.ownerNeighbourhood
          ? { ownerPickupLocation: item.location?.address || item.ownerNeighbourhood }
          : {}),
        lendingTerms: item.lendingTerms,
        ...(Number.isFinite(Number(item.lateFeePerDay)) && Number(item.lateFeePerDay) > 0
          ? { lateFeePerDay: Number(item.lateFeePerDay) }
          : {}),
        ...(Number.isFinite(Number(item.lateFeeGraceHours)) && Number(item.lateFeeGraceHours) > 0
          ? { lateFeeGraceHours: Number(item.lateFeeGraceHours) }
          : {}),
        conditionPhotos: {
          before_delivery:
            Array.isArray(item.images) && item.images.length > 0
              ? [
                  {
                    url: item.images[0],
                    uploadedAt: now,
                    uploadedBy: item.owner,
                    uploaderName: item.ownerName,
                    note: 'Initial listing condition reference'
                  }
                ]
              : [],
          delivery_received: [],
          return_renter: [],
          return_owner: []
        },
        depositRefundStatus: 'pending',
        timeline: [
          {
            status: 'Request Pending',
            timestamp: now,
            note: `Rental request submitted for ${pricing.durationHours}h (${pricing.durationDays}d). Deposit to lock at confirmation: ₹${pricing.depositAmount}; rental charges due at return: ₹${pricing.rentalFee + pricing.deliveryFee}.`
          }
        ]
      });

      return { status: 201, item, newRequest, pricing };
    });

    if (createOutcome.status !== 201) {
      return res.status(createOutcome.status).json(createOutcome.body);
    }

    const { item, newRequest, pricing } = createOutcome;

    // Notify item owner
    await models.Notification.create({
      recipient: item.owner,
      type: 'request_received',
      title: 'New Rental Request',
      message: `${req.user.name} requested to rent "${item.title}" for ${pricing.durationHours} hours.`,
      link: '/orders?tab=listings',
      read: false
    });

    res.status(201).json({
      request: newRequest,
      pricing,
      message: 'Rental request submitted successfully! The provider has been notified to accept.'
    });
  } catch (err) {
    return sendServerError(res, 'requests:create', err, 'Failed to create rental request.');
  }
});

// Owner: Accept rental request
router.patch('/:id/accept', authMiddleware, requireRole(STANDARD_USER_ROLES), async (req, res) => {
  try {
    const outcome = await models.BorrowRequest.runExclusive(async () => {
      const request = await models.BorrowRequest.findById(req.params.id);
      if (!request) {
        return { status: 404, body: { error: 'Rental request not found.' } };
      }

      if (String(request.lender) !== String(req.user._id)) {
        return { status: 403, body: { error: 'Only the item owner can accept this request.' } };
      }

      if (request.status !== 'Request Pending' && request.status !== 'pending') {
        return { status: 400, body: { error: `Cannot accept request in status "${request.status}".` } };
      }

      const acceptItem = await models.Item.findById(request.item);
      if (!acceptItem || acceptItem.isPaused) {
        return {
          status: 409,
          body: { error: 'This item is unavailable or currently paused by the owner.' }
        };
      }

      const dateCheck = validateBookingDates(request.startDate, request.endDate, {
        requireFutureEnd: true,
        item: acceptItem
      });
      if (!dateCheck.valid) {
        return { status: 400, body: { error: dateCheck.error } };
      }

      // Safe simultaneous acceptance check against both awaiting-payment and confirmed reservations
      const existingConflicting = await models.BorrowRequest.find({
        item: request.item,
        _id: { $ne: request._id },
        status: { $in: CONFLICTING_RESERVATION_STATUSES }
      });

      const isConflicting = existingConflicting.some(r =>
        hasDateConflict(request.startDate, request.endDate, r.startDate, r.endDate)
      );

      if (isConflicting) {
        return {
          status: 409,
          body: {
            error: 'Another reservation was already approved or confirmed for this item during the same time window.'
          }
        };
      }

      const now = new Date().toISOString();
      const updatedTimeline = [
        ...(request.timeline || []),
        { status: 'Provider Accepted', timestamp: now, note: 'Owner approved the rental request.' },
        { status: 'Awaiting Demo Payment', timestamp: now, note: 'Renter can now complete simulated checkout.' }
      ];

      const updated = await models.BorrowRequest.findOneAndUpdate(
        {
          _id: request._id,
          status: { $in: ['Request Pending', 'pending'] }
        },
        {
          status: 'Awaiting Demo Payment',
          statusKey: 'awaiting_payment',
          timeline: updatedTimeline
        }
      );

      if (!updated) {
        return {
          status: 409,
          body: { error: 'This rental request was updated concurrently and is no longer pending.' }
        };
      }

      return { status: 200, request, updated };
    });

    if (outcome.status !== 200) {
      return res.status(outcome.status).json(outcome.body);
    }

    // Notify renter
    await models.Notification.create({
      recipient: outcome.request.borrower,
      type: 'request_accepted',
      title: 'Rental Request Accepted!',
      message: `${req.user.name} accepted your rental for "${outcome.request.itemTitle}". Complete simulated checkout to arrange delivery.`,
      link: '/orders',
      read: false
    });

    res.json({
      request: sanitizeOwnerRequestView(outcome.updated),
      message: 'Rental request accepted! Renter has been prompted to complete demo checkout.'
    });
  } catch (err) {
    return sendServerError(res, 'requests:accept', err, 'Failed to accept request.');
  }
});

// Owner: Reject rental request
router.patch('/:id/reject', authMiddleware, requireRole(STANDARD_USER_ROLES), async (req, res) => {
  try {
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    const outcome = await models.BorrowRequest.runExclusive(async () => {
      const request = await models.BorrowRequest.findById(req.params.id);
      if (!request) {
        return { status: 404, body: { error: 'Rental request not found.' } };
      }

      if (String(request.lender) !== String(req.user._id)) {
        return { status: 403, body: { error: 'Only the item owner can reject this request.' } };
      }

      const rejectableStatuses = ['Request Pending', 'pending', 'Provider Accepted', 'Awaiting Demo Payment'];
      if (!rejectableStatuses.includes(request.status)) {
        return {
          status: 400,
          body: { error: `Cannot decline a request in status "${request.status}".` }
        };
      }

      const now = new Date().toISOString();
      const updatedTimeline = [
        ...(request.timeline || []),
        { status: 'Rejected', timestamp: now, note: reason || 'Owner declined request.' }
      ];

      const updated = await models.BorrowRequest.findOneAndUpdate(
        {
          _id: request._id,
          status: { $in: rejectableStatuses }
        },
        {
          status: 'Rejected',
          statusKey: 'rejected',
          timeline: updatedTimeline
        }
      );

      if (!updated) {
        return {
          status: 409,
          body: { error: 'This rental request was updated concurrently and can no longer be rejected.' }
        };
      }

      return { status: 200, request, updated };
    });

    if (outcome.status !== 200) {
      return res.status(outcome.status).json(outcome.body);
    }

    // Notify renter
    await models.Notification.create({
      recipient: outcome.request.borrower,
      type: 'request_declined',
      title: 'Rental Request Declined',
      message: `Your rental request for "${outcome.request.itemTitle}" was declined by the owner.`,
      link: '/orders',
      read: false
    });

    res.json({ request: sanitizeOwnerRequestView(outcome.updated), message: 'Request declined.' });
  } catch (err) {
    return sendServerError(res, 'requests:reject', err, 'Failed to reject request.');
  }
});

// Renter: Simulated Deposit Confirmation Flow (locks security deposit at confirmation; rental charges due at return)
router.post('/:id/simulate-checkout', authMiddleware, requireRole(STANDARD_USER_ROLES), async (req, res) => {
  try {
    const { action } = req.body || {}; // 'success' | 'failure' | 'cancel'
    const outcome = await models.BorrowRequest.runExclusive(async () => {
      const request = await models.BorrowRequest.findById(req.params.id);

      if (!request) {
        return { status: 404, body: { error: 'Rental order not found.' } };
      }

      if (String(request.borrower) !== String(req.user._id)) {
        return { status: 403, body: { error: 'Only the renter can confirm this order.' } };
      }

      if (!['success', 'failure', 'cancel'].includes(action)) {
        return {
          status: 400,
          body: { error: 'Invalid checkout action. Expected "success", "failure", or "cancel".' }
        };
      }

      if (request.depositStatus === 'locked' || request.depositStatus === 'released') {
        if (action === 'success' && request.depositStatus === 'locked' && request.paymentDetails?.transactionId) {
          const existingLedger = await findCompletedCheckoutLedger(request._id, 'security_deposit');
          if (!existingLedger) {
            await createCheckoutLedgerIdempotent({
              orderId: request._id,
              customerId: req.user._id,
              paymentStage: 'security_deposit',
              amount: Number(request.paymentDetails.amount ?? depositDue) || 0,
              rentalFee: 0,
              depositAmount: Number(request.paymentDetails.amount ?? depositDue) || 0,
              deliveryFee: 0,
              transactionId: request.paymentDetails.transactionId,
              status: 'paid',
              method: 'Simulated Deposit Lock (Demo Mode - Recovered Ledger)'
            });
            return {
              status: 200,
              body: {
                success: true,
                recoveredLedger: true,
                transactionId: request.paymentDetails.transactionId,
                request: sanitizeRenterRequestView(request),
                message: `Deposit of ₹${request.depositAmount || 0} already locked; ledger entry reconciled.`
              }
            };
          }
        }
        return {
          status: 409,
          body: { error: 'Security deposit has already been locked for this rental.' }
        };
      }

      if (request.status !== 'Awaiting Demo Payment' && request.status !== 'Provider Accepted') {
        return {
          status: 400,
          body: {
            error: `Cannot confirm order in status "${request.status}". Order must be accepted by owner first.`
          }
        };
      }

      const now = new Date().toISOString();
      const depositDue = Number(request.depositAmount) || 0;
      const rentalDue = (Number(request.rentalFee) || 0) + (Number(request.deliveryFee) || 0);

      if (action === 'failure') {
        await models.Checkout.create({
          orderId: request._id,
          customerId: req.user._id,
          paymentStage: 'security_deposit',
          amount: depositDue,
          rentalFee: 0,
          depositAmount: depositDue,
          deliveryFee: 0,
          transactionId: `DEMO-FAIL-${Date.now()}`,
          status: 'failed',
          note: 'Simulated deposit confirmation failure (no real gateway charge).'
        });

        return {
          status: 400,
          body: {
            success: false,
            error: 'Simulated deposit confirmation failed. Please retry.'
          }
        };
      }

      if (action === 'cancel') {
        const updatedTimeline = [
          ...(request.timeline || []),
          { status: 'Cancelled', timestamp: now, note: 'Renter cancelled order before deposit confirmation.' }
        ];
        const updated = await models.BorrowRequest.findOneAndUpdate(
          {
            _id: request._id,
            status: { $in: ['Awaiting Demo Payment', 'Provider Accepted'] },
            depositStatus: { $nin: ['locked', 'released'] }
          },
          {
            status: 'Cancelled',
            statusKey: 'cancelled',
            timeline: updatedTimeline
          }
        );
        if (!updated) {
          return {
            status: 409,
            body: { error: 'Order state changed concurrently and could not be cancelled.' }
          };
        }
        return { status: 200, body: { success: true, request: updated, message: 'Order cancelled.' } };
      }

      // Recheck item availability and date conflicts right before locking deposit
      const targetItem = await models.Item.findById(request.item);
      if (!targetItem || targetItem.isPaused) {
        return {
          status: 409,
          body: { error: 'This item is no longer available or has been paused by the owner.' }
        };
      }

      const checkoutDateCheck = validateBookingDates(request.startDate, request.endDate, {
        requireFutureEnd: true,
        item: targetItem
      });
      if (!checkoutDateCheck.valid) {
        return { status: 400, body: { error: checkoutDateCheck.error } };
      }

      const existingConfirmedOrders = await models.BorrowRequest.find({
        item: request.item,
        _id: { $ne: request._id },
        status: { $in: CONFIRMED_RESERVATION_STATUSES }
      });

      if (existingConfirmedOrders.some(r => hasDateConflict(request.startDate, request.endDate, r.startDate, r.endDate))) {
        return {
          status: 409,
          body: { error: 'This item has already been confirmed by another renter for overlapping dates.' }
        };
      }

      const transactionId = `DEMO-DEP-${crypto.randomInt(100000, 1000000)}`;
      const deliveryOtp = generateSecureOtp();
      const returnOtp = generateSecureOtp(deliveryOtp);

      const updatedTimeline = [
        ...(request.timeline || []),
        {
          status: 'Deposit Locked',
          timestamp: now,
          note: `Security deposit of ₹${depositDue} recorded and locked (Ref: ${transactionId}). Rental charges (₹${rentalDue}) remain Payment Pending until item return.`
        },
        {
          status: 'Confirmed',
          timestamp: now,
          note: 'Order confirmed and unique handover verification OTP generated (Demo Mode).'
        }
      ];

      const updated = await models.BorrowRequest.findOneAndUpdate(
        {
          _id: request._id,
          status: { $in: ['Awaiting Demo Payment', 'Provider Accepted'] },
          depositStatus: { $nin: ['locked', 'released'] }
        },
        {
          status: 'Confirmed',
          statusKey: 'confirmed',
          paymentStatus: 'deposit_locked',
          depositStatus: 'locked',
          depositLockedAt: now,
          rentalPaymentStatus: 'pending',
          returnStatus: 'none',
          deliveryOtp,
          deliveryOtpVerified: false,
          returnOtp,
          returnOtpVerified: false,
          returnOwnerOtpVerified: false,
          paymentDetails: {
            transactionId,
            paidAt: now,
            amount: depositDue,
            method: 'Simulated Deposit Lock (Demo Mode)'
          },
          depositRefundStatus: 'held',
          timeline: updatedTimeline
        }
      );

      if (!updated) {
        return {
          status: 409,
          body: { error: 'Security deposit has already been locked or order state changed.' }
        };
      }

      await recordCheckoutOrRollback({
        orderId: request._id,
        ledgerPayload: {
          orderId: request._id,
          customerId: req.user._id,
          paymentStage: 'security_deposit',
          amount: depositDue,
          rentalFee: 0,
          depositAmount: depositDue,
          deliveryFee: 0,
          transactionId,
          status: 'paid',
          method: 'Simulated Deposit Lock (Demo Mode - No Real Payment Gateway)'
        },
        rollbackFilter: {
          _id: request._id,
          'paymentDetails.transactionId': transactionId
        },
        rollbackUpdate: {
          status: request.status,
          statusKey: request.statusKey || 'awaiting_payment',
          paymentStatus: request.paymentStatus || 'unpaid',
          depositStatus: request.depositStatus || 'pending',
          depositLockedAt: request.depositLockedAt ?? null,
          rentalPaymentStatus: request.rentalPaymentStatus || 'pending',
          returnStatus: request.returnStatus || 'none',
          deliveryOtp: request.deliveryOtp ?? null,
          deliveryOtpVerified: Boolean(request.deliveryOtpVerified),
          returnOtp: request.returnOtp ?? null,
          returnOtpVerified: Boolean(request.returnOtpVerified),
          returnOwnerOtpVerified: Boolean(request.returnOwnerOtpVerified),
          paymentDetails: request.paymentDetails ?? null,
          depositRefundStatus: request.depositRefundStatus ?? null,
          timeline: request.timeline || []
        }
      });

      return {
        status: 200,
        notifyOwner: { request, updated, depositDue },
        body: {
          success: true,
          transactionId,
          request: sanitizeRenterRequestView(updated),
          message: `Deposit of ₹${depositDue} locked! Order is confirmed and your Demo Delivery OTP is visible in My Rentals.`
        }
      };
    });

    if (outcome.notifyOwner) {
      const { request, depositDue } = outcome.notifyOwner;
      await Promise.all([
        models.Notification.create({
          recipient: request.lender,
          type: 'payment_confirmed',
          title: 'Rental Confirmed & Deposit Locked',
          message: `Renter locked ₹${depositDue} security deposit for "${request.itemTitle}". Rental charges remain pending until return.`,
          link: '/orders?tab=listings',
          read: false
        }),
        models.Notification.create({
          recipient: request.borrower,
          type: 'delivery_otp',
          title: 'Demo Delivery OTP Ready',
          message: `Your order for "${request.itemTitle}" is confirmed. Open My Rentals to view your Demo Delivery OTP before handover.`,
          link: '/orders',
          read: false
        })
      ]);
    }

    return res.status(outcome.status).json(outcome.body);
  } catch (err) {
    return sendServerError(res, 'requests:simulate-checkout', err, 'Checkout failed.');
  }
});

// Renter: Request Return (marks item as return requested; NOT a confirmed return)
router.patch('/:id/request-return', authMiddleware, requireRole(STANDARD_USER_ROLES), async (req, res) => {
  try {
    const outcome = await models.BorrowRequest.runExclusive(async () => {
      const request = await models.BorrowRequest.findById(req.params.id);
      if (!request) {
        return { status: 404, body: { error: 'Rental order not found.' } };
      }

      if (String(request.borrower) !== String(req.user._id)) {
        return { status: 403, body: { error: 'Only the renter can request a return.' } };
      }

      if (!['Delivered', 'active'].includes(request.status)) {
        return {
          status: 400,
          body: { error: `Cannot request return while order is in status "${request.status}".` }
        };
      }

      const now = new Date().toISOString();
      const returnOtp = request.returnOtp || generateSecureOtp();
      const returnOwnerOtp =
        request.returnOwnerOtp && request.returnOwnerOtp !== returnOtp
          ? request.returnOwnerOtp
          : generateSecureOtp(returnOtp);

      const hasAssignedRider = Boolean(request.deliveryPartner?.partnerId);
      const updatedTimeline = [
        ...(request.timeline || []),
        {
          status: 'Return Requested',
          timestamp: now,
          note: hasAssignedRider
            ? `Renter initiated item return. Return pickup task sent to assigned delivery partner (${request.deliveryPartner.name || request.deliveryPartner.partnerName || 'Delivery Partner'}).`
            : 'Renter initiated item return. Waiting for owner to confirm physical receipt.'
        }
      ];

      const updated = await models.BorrowRequest.findOneAndUpdate(
        {
          _id: request._id,
          status: { $in: ['Delivered', 'active'] }
        },
        {
          status: 'Return Requested',
          statusKey: 'return_requested',
          returnStatus: 'requested',
          returnRequestedAt: now,
          returnOtp,
          returnOtpVerified: false,
          returnOwnerOtp,
          returnOwnerOtpVerified: false,
          timeline: updatedTimeline
        }
      );

      if (!updated) {
        return {
          status: 409,
          body: { error: 'Order state changed concurrently and could not initiate return.' }
        };
      }

      return { status: 200, request, updated, hasAssignedRider };
    });

    if (outcome.status !== 200) {
      return res.status(outcome.status).json(outcome.body);
    }

    const { request, updated, hasAssignedRider } = outcome;
    const notifications = [
      models.Notification.create({
        recipient: request.lender,
        type: 'return_requested',
        title: 'Return Requested — Owner Handover OTP Ready',
        message: hasAssignedRider
          ? `${req.user.name} requested return for "${request.itemTitle}". Your assigned delivery partner will collect it and return it to you. View your Demo Return-to-Owner OTP in My Listed Items & Requests.`
          : `${req.user.name} marked "${request.itemTitle}" for return. Please confirm once you receive the item.`,
        link: '/orders?tab=listings',
        read: false
      })
    ];

    if (hasAssignedRider) {
      notifications.push(
        models.Notification.create({
          recipient: request.deliveryPartner.partnerId,
          type: 'return_task_assigned',
          title: 'Return Pickup Task Assigned',
          message: `${req.user.name} requested return for "${request.itemTitle}". Collect using Renter Return OTP, then deliver back to ${request.lenderName} using Owner Handover OTP.`,
          link: '/delivery',
          read: false
        })
      );
    }

    await Promise.all(notifications);

    res.json({
      request: sanitizeRenterRequestView(updated),
      message: 'Return requested! Deposit stays locked until return handover is completed, the owner confirms receipt, and rental payment is finished.'
    });
  } catch (err) {
    return sendServerError(res, 'requests:request-return', err, 'Failed to request return.');
  }
});

// Owner ONLY: Confirm item has actually been received
router.patch('/:id/confirm-return', authMiddleware, requireRole(STANDARD_USER_ROLES), async (req, res) => {
  try {
    const outcome = await models.BorrowRequest.runExclusive(async () => {
      const request = await models.BorrowRequest.findById(req.params.id);
      if (!request) {
        return { status: 404, body: { error: 'Rental order not found.' } };
      }

      if (String(request.lender) !== String(req.user._id)) {
        return {
          status: 403,
          body: { error: 'Only the item owner can confirm that the returned item was received.' }
        };
      }

      if (request.returnStatus === 'confirmed' || request.status === 'Return Confirmed' || request.status === 'Deposit Refunded') {
        return { status: 409, body: { error: 'Return has already been confirmed by the owner.' } };
      }

      const hasAssignedRider = Boolean(request.deliveryPartner?.partnerId);
      if (hasAssignedRider) {
        if (request.status !== 'Returned') {
          return {
            status: 400,
            body: {
              error: `Cannot confirm return while order is in status "${request.status}". The assigned delivery partner must first verify the Renter Return OTP and Owner Handover OTP so status reaches Returned.`
            }
          };
        }
        if (request.returnOwnerOtp && !request.returnOwnerOtpVerified) {
          return {
            status: 400,
            body: {
              error: 'Owner handover OTP must be verified by the delivery partner before confirming final receipt.'
            }
          };
        }
      } else if (!['Return Requested', 'Returned'].includes(request.status)) {
        return {
          status: 400,
          body: {
            error: `Cannot confirm return while order is in status "${request.status}". The renter must mark the item as returned first.`
          }
        };
      }

      const now = new Date().toISOString();
      const updatedTimeline = [
        ...(request.timeline || []),
        {
          status: 'Return Confirmed',
          timestamp: now,
          note: `Owner ${req.user.name} confirmed physical receipt of the returned item.`
        }
      ];

      const updated = await models.BorrowRequest.findOneAndUpdate(
        {
          _id: request._id,
          returnStatus: { $ne: 'confirmed' },
          status: { $in: hasAssignedRider ? ['Returned'] : ['Return Requested', 'Returned'] }
        },
        {
          status: 'Return Confirmed',
          statusKey: 'return_confirmed',
          returnStatus: 'confirmed',
          confirmedReturnedAt: now,
          returnConfirmedBy: req.user._id,
          timeline: updatedTimeline
        }
      );

      if (!updated) {
        return {
          status: 409,
          body: { error: 'Return has already been confirmed or order state changed concurrently.' }
        };
      }

      return { status: 200, updated, request };
    });

    if (outcome.status !== 200) {
      return res.status(outcome.status).json(outcome.body);
    }

    await models.Notification.create({
      recipient: outcome.request.borrower,
      type: 'return_confirmed',
      title: 'Item Return Confirmed',
      message: `Owner confirmed receipt of "${outcome.request.itemTitle}".`,
      link: '/orders',
      read: false
    });

    res.json({
      request: sanitizeOwnerRequestView(outcome.updated),
      message: 'Return confirmed! Deposit can be released once rental payment is completed.'
    });
  } catch (err) {
    return sendServerError(res, 'requests:confirm-return', err, 'Failed to confirm return.');
  }
});

// Renter ONLY: Pay return-time rental charges (rentalFee + deliveryFee + confirmed lateFee if any)
router.post('/:id/pay-rent', authMiddleware, requireRole(STANDARD_USER_ROLES), async (req, res) => {
  try {
    const { action, confirmLateCharges } = req.body || {}; // 'success' | 'failure'
    const outcome = await models.BorrowRequest.runExclusive(async () => {
      const request = await models.BorrowRequest.findById(req.params.id);
      if (!request) {
        return { status: 404, body: { error: 'Rental order not found.' } };
      }

      if (String(request.borrower) !== String(req.user._id)) {
        return { status: 403, body: { error: 'Only the renter can pay the rental charges for this order.' } };
      }

      if (!['success', 'failure'].includes(action)) {
        return {
          status: 400,
          body: { error: 'Invalid payment action. Expected "success" or "failure".' }
        };
      }

      if (request.rentalPaymentStatus === 'completed') {
        if (action === 'success' && request.rentalPaymentDetails?.transactionId) {
          const existingLedger = await findCompletedCheckoutLedger(request._id, 'rental_charges');
          if (!existingLedger) {
            const recAmount = Number(request.rentalPaymentDetails.amount) || ((Number(request.rentalFee) || 0) + (Number(request.deliveryFee) || 0) + (Number(request.lateFeePaid) || 0));
            const recLate = Number(request.rentalPaymentDetails.lateFeePaid ?? request.lateFeePaid) || 0;
            await createCheckoutLedgerIdempotent({
              orderId: request._id,
              customerId: req.user._id,
              paymentStage: 'rental_charges',
              amount: recAmount,
              rentalFee: Number(request.rentalFee) || 0,
              depositAmount: 0,
              deliveryFee: Number(request.deliveryFee) || 0,
              lateFee: recLate,
              transactionId: request.rentalPaymentDetails.transactionId,
              status: 'paid',
              method: 'Simulated Return-Time Rental Payment (Demo Mode - Recovered Ledger)'
            });
            return {
              status: 200,
              body: {
                success: true,
                recoveredLedger: true,
                transactionId: request.rentalPaymentDetails.transactionId,
                amount: recAmount,
                lateFeePaid: recLate,
                request: sanitizeRenterRequestView(request),
                message: `Rental payment of ₹${recAmount} already recorded; ledger entry reconciled.`
              }
            };
          }
        }
        return {
          status: 409,
          body: { error: 'Rental payment has already been completed for this order.' }
        };
      }

      if (request.returnStatus !== 'confirmed' || !['Return Confirmed', 'Deposit Refund Pending'].includes(request.status)) {
        return {
          status: 400,
          body: {
            error: `Rental charges can only be paid after the item is returned and confirmed by the owner (current status: "${request.status}").`
          }
        };
      }

      const lateSummary = calculateLateReturnSummary(request);
      const baseRentalDue = (Number(request.rentalFee) || 0) + (Number(request.deliveryFee) || 0);
      const lateFeeDue = lateSummary.lateFee || 0;
      const totalDue = baseRentalDue + lateFeeDue;
      const now = new Date().toISOString();

      if (action === 'failure') {
        await models.Checkout.create({
          orderId: request._id,
          customerId: req.user._id,
          paymentStage: 'rental_charges',
          amount: totalDue,
          rentalFee: Number(request.rentalFee) || 0,
          depositAmount: 0,
          deliveryFee: Number(request.deliveryFee) || 0,
          lateFee: lateFeeDue,
          transactionId: `DEMO-RENT-FAIL-${Date.now()}`,
          status: 'failed',
          note: 'Simulated return-time rental payment failure (no real gateway charge).'
        });

        return {
          status: 400,
          body: { success: false, error: 'Simulated rental payment failed. Please try again.' }
        };
      }

      if (lateFeeDue > 0 && confirmLateCharges !== true) {
        return {
          status: 400,
          body: {
            error: `Applicable late charges of ₹${lateFeeDue} require your explicit confirmation before payment.`,
            lateReturnSummary: lateSummary
          }
        };
      }

      const transactionId = `DEMO-RENT-${crypto.randomInt(100000, 1000000)}`;

      const updatedTimeline = [
        ...(request.timeline || []),
        {
          status: 'Payment Completed',
          timestamp: now,
          note:
            lateFeeDue > 0
              ? `Simulated rental payment of ₹${totalDue} recorded (includes confirmed ₹${lateFeeDue} late fee; Ref: ${transactionId}).`
              : `Simulated rental charge payment of ₹${totalDue} recorded (Ref: ${transactionId}).`
        }
      ];

      const updated = await models.BorrowRequest.findOneAndUpdate(
        {
          _id: request._id,
          returnStatus: 'confirmed',
          status: { $in: ['Return Confirmed', 'Deposit Refund Pending'] },
          rentalPaymentStatus: { $ne: 'completed' }
        },
        {
          rentalPaymentStatus: 'completed',
          paymentStatus: 'paid',
          rentalPaidAt: now,
          lateFeePaid: lateFeeDue,
          rentalPaymentDetails: {
            transactionId,
            paidAt: now,
            amount: totalDue,
            baseRentalDue,
            lateFeePaid: lateFeeDue,
            method: 'Simulated Return-Time Rental Payment (Demo Mode)'
          },
          timeline: updatedTimeline
        }
      );

      if (!updated) {
        return {
          status: 409,
          body: { error: 'Rental payment has already been completed or return is not confirmed.' }
        };
      }

      await recordCheckoutOrRollback({
        orderId: request._id,
        ledgerPayload: {
          orderId: request._id,
          customerId: req.user._id,
          paymentStage: 'rental_charges',
          amount: totalDue,
          rentalFee: Number(request.rentalFee) || 0,
          depositAmount: 0,
          deliveryFee: Number(request.deliveryFee) || 0,
          lateFee: lateFeeDue,
          transactionId,
          status: 'paid',
          method: 'Simulated Return-Time Rental Payment (Demo Mode - No Real Payment Gateway)'
        },
        rollbackFilter: {
          _id: request._id,
          'rentalPaymentDetails.transactionId': transactionId
        },
        rollbackUpdate: {
          rentalPaymentStatus: request.rentalPaymentStatus || 'pending',
          paymentStatus: request.paymentStatus || 'deposit_locked',
          rentalPaidAt: request.rentalPaidAt ?? null,
          lateFeePaid: request.lateFeePaid ?? null,
          rentalPaymentDetails: request.rentalPaymentDetails ?? null,
          timeline: request.timeline || []
        }
      });

      return {
        status: 200,
        notifyOwner: { request, totalDue },
        body: {
          success: true,
          transactionId,
          amount: totalDue,
          lateFeePaid: lateFeeDue,
          request: sanitizeRenterRequestView(updated),
          message: `Rental payment of ₹${totalDue} completed!`
        }
      };
    });

    if (outcome.notifyOwner) {
      const { request, totalDue } = outcome.notifyOwner;
      await models.Notification.create({
        recipient: request.lender,
        type: 'rent_paid',
        title: 'Rental Payment Completed',
        message: `Renter completed ₹${totalDue} rental payment for "${request.itemTitle}".`,
        link: '/orders?tab=listings',
        read: false
      });
    }

    return res.status(outcome.status).json(outcome.body);
  } catch (err) {
    return sendServerError(res, 'requests:pay-rent', err, 'Failed to process rental payment.');
  }
});

// Owner ONLY: Release security deposit ONLY after (1) owner confirms return AND (2) rental payment completed
router.post('/:id/release-deposit', authMiddleware, requireRole(STANDARD_USER_ROLES), async (req, res) => {
  try {
    const { deductionAmount, notes } = req.body || {};
    const outcome = await models.BorrowRequest.runExclusive(async () => {
      const request = await models.BorrowRequest.findById(req.params.id);
      if (!request) {
        return { status: 404, body: { error: 'Rental order not found.' } };
      }

      if (String(request.lender) !== String(req.user._id)) {
        return {
          status: 403,
          body: { error: 'Only the item owner can release the security deposit.' }
        };
      }

      if (
        request.depositStatus === 'released' ||
        request.depositRefundStatus === 'refunded' ||
        request.status === 'Deposit Refunded'
      ) {
        if (request.depositSettlementDetails?.transactionId) {
          const existingLedger = await findCompletedCheckoutLedger(request._id, 'deposit_settlement');
          if (!existingLedger) {
            const recRefunded = Number(request.depositSettlementDetails.amount ?? request.depositRefundAmount) || 0;
            const recDeducted = Number(request.depositSettlementDetails.deductionApplied ?? request.depositDeductionAmount) || 0;
            await createCheckoutLedgerIdempotent({
              orderId: request._id,
              customerId: request.borrower,
              paymentStage: 'deposit_settlement',
              amount: recRefunded,
              rentalFee: 0,
              depositAmount: Number(request.depositAmount) || 0,
              deductionAmount: recDeducted,
              deliveryFee: 0,
              transactionId: request.depositSettlementDetails.transactionId,
              status: 'settled',
              method: 'Deposit Settlement (Demo Mode - Recovered Ledger)'
            });
            return {
              status: 200,
              recoveredLedger: true,
              updated: request,
              request,
              refundedAmount: recRefunded,
              deductionApplied: recDeducted
            };
          }
        }
        return {
          status: 409,
          body: { error: 'Security deposit has already been released for this order.' }
        };
      }

      const effectiveDepositStatus =
        request.depositStatus ||
        (request.depositRefundStatus === 'held' || request.depositRefundStatus === 'pending_approval'
          ? 'locked'
          : 'pending');

      if (effectiveDepositStatus !== 'locked') {
        return {
          status: 400,
          body: { error: 'Security deposit must be locked before it can be released.' }
        };
      }

      if (request.returnStatus !== 'confirmed') {
        return {
          status: 400,
          body: {
            error: 'Deposit remains locked: owner must confirm the item has been returned before releasing the deposit.'
          }
        };
      }

      if (request.rentalPaymentStatus !== 'completed') {
        return {
          status: 400,
          body: {
            error: 'Deposit remains locked: renter must complete rental payment before releasing the deposit.'
          }
        };
      }

      const orderDisputes = await models.Dispute.find({ orderId: request._id });
      const activeDispute = orderDisputes.find((d) =>
        ['Open', 'Awaiting Response', 'Under Review'].includes(d.status)
      );
      if (request.hasActiveDispute || activeDispute) {
        return {
          status: 409,
          body: {
            error: 'Deposit remains locked while a damage or issue dispute is unresolved.'
          }
        };
      }

      const resolvedDispute = orderDisputes.find((d) => d.status === 'Resolved');
      const agreedDisputeDeduction = resolvedDispute ? Number(resolvedDispute.agreedDeduction) || 0 : 0;

      const depositTotal = Number(request.depositAmount) || 0;
      const requestedDeduction =
        deductionAmount !== undefined && deductionAmount !== null && deductionAmount !== ''
          ? parseFloat(deductionAmount)
          : agreedDisputeDeduction;

      if (!Number.isFinite(requestedDeduction) || requestedDeduction < 0 || requestedDeduction > depositTotal) {
        return {
          status: 400,
          body: { error: 'Deduction amount must be between 0 and the held deposit.' }
        };
      }

      if (requestedDeduction > 0 && !resolvedDispute) {
        return {
          status: 400,
          body: {
            error: 'Deposit deductions require an agreed, resolved damage dispute first. Automatic or unilateral deductions are not permitted.'
          }
        };
      }

      if (resolvedDispute && requestedDeduction !== agreedDisputeDeduction) {
        return {
          status: 400,
          body: {
            error: `Deduction must match the mutually agreed dispute deduction of ₹${agreedDisputeDeduction}.`
          }
        };
      }

      const refundedAmount = Math.max(0, depositTotal - requestedDeduction);
      const now = new Date().toISOString();
      const settlementTxnId = `DEMO-REF-${crypto.randomInt(100000, 1000000)}`;

      const updatedTimeline = [
        ...(request.timeline || []),
        {
          status: 'Deposit Refund Released',
          timestamp: now,
          note:
            (typeof notes === 'string' && notes.trim()) ||
            (requestedDeduction > 0
              ? `Return confirmed, payment completed, and dispute settled. ₹${refundedAmount} refunded (₹${requestedDeduction} agreed deduction).`
              : `Return confirmed and rental payment completed. ₹${refundedAmount} security deposit refund released.`)
        }
      ];

      const updated = await models.BorrowRequest.findOneAndUpdate(
        {
          _id: request._id,
          returnStatus: 'confirmed',
          rentalPaymentStatus: 'completed',
          hasActiveDispute: { $ne: true },
          depositStatus: { $ne: 'released' },
          status: { $ne: 'Deposit Refunded' }
        },
        {
          status: 'Deposit Refunded',
          statusKey: 'deposit_refunded',
          depositStatus: 'released',
          depositRefundStatus: requestedDeduction > 0 ? 'deducted' : 'refunded',
          depositRefundedAt: now,
          depositReleasedBy: req.user._id,
          depositRefundAmount: refundedAmount,
          depositDeductionAmount: requestedDeduction,
          depositSettlementDetails: {
            transactionId: settlementTxnId,
            settledAt: now,
            amount: refundedAmount,
            deductionApplied: requestedDeduction,
            method:
              requestedDeduction > 0
                ? `Deposit Settlement (₹${refundedAmount} released, ₹${requestedDeduction} agreed deduction - Demo Mode)`
                : 'Full Security Deposit Release (Demo Mode)'
          },
          confirmedReturnedAt: request.confirmedReturnedAt || now,
          timeline: updatedTimeline
        }
      );

      if (!updated) {
        return {
          status: 409,
          body: { error: 'Security deposit has already been released or settlement preconditions changed.' }
        };
      }

      await recordCheckoutOrRollback({
        orderId: request._id,
        ledgerPayload: {
          orderId: request._id,
          customerId: request.borrower,
          paymentStage: 'deposit_settlement',
          amount: refundedAmount,
          rentalFee: 0,
          depositAmount: depositTotal,
          deductionAmount: requestedDeduction,
          deliveryFee: 0,
          transactionId: settlementTxnId,
          status: 'settled',
          method:
            requestedDeduction > 0
              ? `Deposit Settlement (₹${refundedAmount} released, ₹${requestedDeduction} agreed deduction - Demo Mode)`
              : 'Full Security Deposit Release (Demo Mode - No Real Payment Gateway)'
        },
        rollbackFilter: {
          _id: request._id,
          'depositSettlementDetails.transactionId': settlementTxnId
        },
        rollbackUpdate: {
          status: request.status,
          statusKey: request.statusKey || 'return_confirmed',
          depositStatus: request.depositStatus || 'locked',
          depositRefundStatus: request.depositRefundStatus || 'held',
          depositRefundedAt: request.depositRefundedAt ?? null,
          depositReleasedBy: request.depositReleasedBy ?? null,
          depositRefundAmount: request.depositRefundAmount ?? null,
          depositDeductionAmount: request.depositDeductionAmount ?? null,
          depositSettlementDetails: request.depositSettlementDetails ?? null,
          timeline: request.timeline || []
        }
      });

      return { status: 200, updated, request, refundedAmount, deductionApplied: requestedDeduction };
    });

    if (outcome.status !== 200) {
      return res.status(outcome.status).json(outcome.body);
    }

    if (!outcome.recoveredLedger) {
      await models.Notification.create({
        recipient: outcome.request.borrower,
        type: 'deposit_refunded',
        title: 'Deposit Refund Released!',
        message: `₹${outcome.refundedAmount} security deposit for "${outcome.request.itemTitle}" has been released.`,
        link: '/orders',
        read: false
      });
    }

    res.json({
      request: sanitizeOwnerRequestView(outcome.updated),
      refundedAmount: outcome.refundedAmount,
      ...(outcome.recoveredLedger ? { recoveredLedger: true } : {}),
      message: outcome.recoveredLedger
        ? `Deposit refund of ₹${outcome.refundedAmount} already released; settlement ledger reconciled.`
        : `Deposit refund of ₹${outcome.refundedAmount} released.`
    });
  } catch (err) {
    return sendServerError(res, 'requests:release-deposit', err, 'Failed to release deposit refund.');
  }
});

function sanitizeOwnerRequestView(request) {
  const { customerLocation, deliveryAddress, deliveryOtp, returnOtp, otpVerificationGuard, ...safe } = request;
  return safe;
}

function sanitizeRenterRequestView(request) {
  const { returnOwnerOtp, otpVerificationGuard, ...safe } = request;
  return safe;
}

async function enrichRequestsWithLateReturn(requests, notifyIfOverdue = false) {
  const enriched = [];
  for (const r of requests) {
    const lateReturnSummary = calculateLateReturnSummary(r);
    if (
      notifyIfOverdue &&
      lateReturnSummary.isOverdue &&
      ['Delivered', 'active', 'Return Requested', 'Return Collected'].includes(r.status) &&
      !r.overdueNotifiedAt
    ) {
      const now = new Date().toISOString();
      await models.BorrowRequest.findByIdAndUpdate(r._id, { overdueNotifiedAt: now });
      await models.Notification.create({
        recipient: r.borrower,
        type: 'rental_overdue',
        title: 'Rental Overdue Notice',
        message: `"${r.itemTitle}" is overdue by ${lateReturnSummary.overdueHours}h. Please initiate return as soon as possible.`,
        link: '/orders',
        read: false
      });
    }
    enriched.push({ ...r, lateReturnSummary });
  }
  return enriched;
}

// Transaction history for authenticated user's own rentals (renter or owner)
router.get('/transactions', authMiddleware, requireRole(STANDARD_USER_ROLES), async (req, res) => {
  try {
    const [allOrders, allCheckouts] = await Promise.all([
      models.BorrowRequest.find({}),
      models.Checkout.find({})
    ]);

    const myOrderMap = new Map();
    for (const o of allOrders) {
      if (String(o.borrower) === String(req.user._id) || String(o.lender) === String(req.user._id)) {
        myOrderMap.set(String(o._id), o);
      }
    }

    const transactions = allCheckouts
      .filter((txn) => myOrderMap.has(String(txn.orderId)))
      .map((txn) => {
        const order = myOrderMap.get(String(txn.orderId));
        return {
          ...txn,
          itemTitle: order?.itemTitle,
          roleInOrder: String(order?.lender) === String(req.user._id) ? 'owner' : 'renter'
        };
      })
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    res.json({ transactions });
  } catch (err) {
    return sendServerError(res, 'requests:transactions', err, 'Failed to retrieve transactions.');
  }
});

// Get Before & After Item Condition Photos (authorized owner & renter only)
router.get('/:id/condition-photos', authMiddleware, requireRole(STANDARD_USER_ROLES), async (req, res) => {
  try {
    const request = await models.BorrowRequest.findById(req.params.id);
    if (!request) {
      return res.status(404).json({ error: 'Rental order not found.' });
    }

    const isParticipant =
      String(request.borrower) === String(req.user._id) ||
      String(request.lender) === String(req.user._id);

    if (!isParticipant) {
      return res.status(403).json({ error: 'Access denied. Only the order owner and renter can view condition photos.' });
    }

    res.json({
      conditionPhotos: request.conditionPhotos || {
        before_delivery: [],
        delivery_received: [],
        return_renter: [],
        return_owner: []
      }
    });
  } catch (err) {
    return sendServerError(res, 'requests:condition-photos:get', err, 'Failed to retrieve condition photos.');
  }
});

// Upload / associate Before & After Condition Photos to a specific rental stage
router.post('/:id/condition-photos', authMiddleware, requireRole(STANDARD_USER_ROLES), async (req, res) => {
  try {
    const { stage, photos, note } = req.body || {};
    const validStages = ['before_delivery', 'delivery_received', 'return_renter', 'return_owner'];
    if (!validStages.includes(stage)) {
      return res.status(400).json({
        error: `stage must be one of: ${validStages.join(', ')}.`
      });
    }

    if (!Array.isArray(photos) || photos.length === 0) {
      return res.status(400).json({ error: 'Please upload at least one valid condition image.' });
    }

    const cleanUrls = photos
      .map((u) => (typeof u === 'string' ? u.trim() : ''))
      .filter((u) => u && (u.startsWith('/uploads/') || /^https?:\/\//i.test(u)))
      .slice(0, 6);

    if (cleanUrls.length === 0) {
      return res.status(400).json({ error: 'Invalid photo URLs provided.' });
    }

    const request = await models.BorrowRequest.findById(req.params.id);
    if (!request) {
      return res.status(404).json({ error: 'Rental order not found.' });
    }

    const isBorrower = String(request.borrower) === String(req.user._id);
    const isLender = String(request.lender) === String(req.user._id);
    if (!isBorrower && !isLender) {
      return res.status(403).json({ error: 'Access denied. Only order participants can upload condition photos.' });
    }

    if ((stage === 'before_delivery' || stage === 'return_owner') && !isLender) {
      return res.status(403).json({ error: `Only the item owner can upload "${stage}" condition photos.` });
    }
    if ((stage === 'delivery_received' || stage === 'return_renter') && !isBorrower) {
      return res.status(403).json({ error: `Only the renter can upload "${stage}" condition photos.` });
    }

    const now = new Date().toISOString();
    const existing = request.conditionPhotos || {
      before_delivery: [],
      delivery_received: [],
      return_renter: [],
      return_owner: []
    };

    const newEntries = cleanUrls.map((url) => ({
      url,
      uploadedAt: now,
      uploadedBy: req.user._id,
      uploaderName: req.user.name,
      ...(typeof note === 'string' && note.trim() ? { note: note.trim() } : {})
    }));

    const updatedConditionPhotos = {
      ...existing,
      [stage]: [...(existing[stage] || []), ...newEntries]
    };

    const updated = await models.BorrowRequest.findByIdAndUpdate(request._id, {
      conditionPhotos: updatedConditionPhotos
    });

    res.status(201).json({
      conditionPhotos: updated.conditionPhotos,
      message: 'Condition photos recorded with timestamp.'
    });
  } catch (err) {
    return sendServerError(res, 'requests:condition-photos:create', err, 'Failed to save condition photos.');
  }
});

// Renter's Orders list (Items I Rented)
router.get('/borrowing', authMiddleware, requireRole(STANDARD_USER_ROLES), async (req, res) => {
  try {
    const requests = await models.BorrowRequest.find({ borrower: req.user._id });
    requests.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    const enriched = await enrichRequestsWithLateReturn(requests, true);
    res.json({ requests: enriched.map(sanitizeRenterRequestView) });
  } catch (err) {
    return sendServerError(res, 'requests:orders:list', err, 'Failed to retrieve orders.');
  }
});

// Renter's Orders alias
router.get('/customer', authMiddleware, requireRole(STANDARD_USER_ROLES), async (req, res) => {
  try {
    const requests = await models.BorrowRequest.find({ borrower: req.user._id });
    requests.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    const enriched = await enrichRequestsWithLateReturn(requests, true);
    res.json({ requests: enriched.map(sanitizeRenterRequestView) });
  } catch (err) {
    return sendServerError(res, 'requests:orders:list', err, 'Failed to retrieve orders.');
  }
});

// Listing Owner's Incoming Requests & Active Rentals list
router.get('/lending', authMiddleware, requireRole(STANDARD_USER_ROLES), async (req, res) => {
  try {
    const requests = await models.BorrowRequest.find({ lender: req.user._id });
    requests.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    const enriched = await enrichRequestsWithLateReturn(requests, false);
    res.json({ requests: enriched.map(sanitizeOwnerRequestView) });
  } catch (err) {
    return sendServerError(res, 'requests:rentals:list', err, 'Failed to retrieve rentals.');
  }
});

// Listing Owner's Incoming Requests alias
router.get('/provider', authMiddleware, requireRole(STANDARD_USER_ROLES), async (req, res) => {
  try {
    const requests = await models.BorrowRequest.find({ lender: req.user._id });
    requests.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    const enriched = await enrichRequestsWithLateReturn(requests, false);
    res.json({ requests: enriched.map(sanitizeOwnerRequestView) });
  } catch (err) {
    return sendServerError(res, 'requests:rentals:list', err, 'Failed to retrieve rentals.');
  }
});

// Single request detail
router.get('/:id', authMiddleware, requireRole(STANDARD_USER_ROLES), async (req, res) => {
  try {
    const request = await models.BorrowRequest.findById(req.params.id);
    if (!request) {
      return res.status(404).json({ error: 'Rental order not found.' });
    }

    const isBorrower = String(request.borrower) === String(req.user._id);
    const isLender = String(request.lender) === String(req.user._id);

    if (!isBorrower && !isLender) {
      return res.status(403).json({ error: 'Unauthorized to view this order.' });
    }

    const withLate = { ...request, lateReturnSummary: calculateLateReturnSummary(request) };
    res.json({ request: isBorrower ? sanitizeRenterRequestView(withLate) : sanitizeOwnerRequestView(withLate) });
  } catch (err) {
    return sendServerError(res, 'requests:get', err, 'Failed to fetch order.');
  }
});

export default router;
