import express from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { models } from '../db.js';
import {
  signToken,
  authMiddleware,
  requireRole
} from '../auth.js';
import { sendServerError } from '../utils/httpError.js';

const router = express.Router();

const MAX_OTP_ATTEMPTS = 5;
const OTP_LOCKOUT_MS = 60 * 1000;

function generateSecureOtp(excludeOtp = '') {
  let otp;
  do {
    otp = String(crypto.randomInt(100000, 1000000));
  } while (excludeOtp && otp === String(excludeOtp));
  return otp;
}

async function verifyOrderOtpWithThrottle({ order, stepKey, expectedOtp, providedOtp, invalidErrorMessage }) {
  const nowMs = Date.now();
  const guardMap = { ...(order.otpVerificationGuard || {}) };
  const currentEntry = guardMap[stepKey] || { failedAttempts: 0, lockedUntil: null };
  const lockedUntilMs = currentEntry.lockedUntil ? new Date(currentEntry.lockedUntil).getTime() : 0;

  if (Number.isFinite(lockedUntilMs) && lockedUntilMs > nowMs) {
    return {
      ok: false,
      status: 429,
      body: {
        error: 'Too many failed OTP attempts. Verification is temporarily locked. Please wait before trying again.',
        retryAfterSeconds: Math.ceil((lockedUntilMs - nowMs) / 1000),
        lockedUntil: currentEntry.lockedUntil
      }
    };
  }

  const baseAttempts =
    currentEntry.lockedUntil && lockedUntilMs <= nowMs ? 0 : Number(currentEntry.failedAttempts) || 0;
  const candidate = typeof providedOtp === 'string' || typeof providedOtp === 'number' ? String(providedOtp).trim() : '';

  if (!candidate || candidate !== String(expectedOtp)) {
    const failedAttempts = baseAttempts + 1;
    const isLockedNow = failedAttempts >= MAX_OTP_ATTEMPTS;
    const lockedUntil = isLockedNow ? new Date(nowMs + OTP_LOCKOUT_MS).toISOString() : null;
    guardMap[stepKey] = {
      failedAttempts,
      lockedUntil,
      lastFailedAt: new Date(nowMs).toISOString()
    };
    await models.BorrowRequest.findByIdAndUpdate(order._id, { otpVerificationGuard: guardMap });

    if (isLockedNow) {
      return {
        ok: false,
        status: 429,
        body: {
          error: 'Too many failed OTP attempts. Verification temporarily locked for 60 seconds.',
          retryAfterSeconds: Math.ceil(OTP_LOCKOUT_MS / 1000),
          lockedUntil
        }
      };
    }

    return {
      ok: false,
      status: 400,
      body: {
        error: invalidErrorMessage,
        remainingAttempts: MAX_OTP_ATTEMPTS - failedAttempts
      }
    };
  }

  delete guardMap[stepKey];
  return { ok: true, nextGuardMap: guardMap };
}

const ACTIVE_DELIVERY_STATUSES = [
  'Delivery Partner Assigned',
  'Picked Up',
  'Out for Delivery'
];

const RETURN_TASK_STATUSES = [
  'Return Requested',
  'Return Collected'
];

function sanitizeDeliveryAccount(account) {
  const safe = { ...account };
  delete safe.password;
  delete safe.approvalStatus;
  delete safe.reviewedAt;
  delete safe.reviewedBy;
  delete safe.reviewNote;
  return safe;
}

function sanitizeAvailableOrder(order) {
  return {
    _id: order._id,
    item: order.item,
    itemTitle: order.itemTitle,
    itemImage: order.itemImage,
    category: order.category,
    lenderName: order.lenderName,
    deliveryFee: order.deliveryFee,
    startDate: order.startDate,
    endDate: order.endDate,
    status: order.status,
    statusKey: order.statusKey,
    createdAt: order.createdAt
  };
}

function sanitizeAssignedOrder(order) {
  return {
    _id: order._id,
    item: order.item,
    itemTitle: order.itemTitle,
    itemImage: order.itemImage,
    category: order.category,
    borrowerName: order.borrowerName,
    lenderName: order.lenderName,
    deliveryAddress: order.deliveryAddress,
    ownerPickupLocation: order.ownerPickupLocation || '',
    pickupInstructions: order.pickupInstructions,
    pickupCode: order.pickupCode,
    returnCode: order.returnCode,
    deliveryFee: order.deliveryFee,
    startDate: order.startDate,
    endDate: order.endDate,
    status: order.status,
    statusKey: order.statusKey,
    returnStatus: order.returnStatus,
    returnOtpVerified: Boolean(order.returnOtpVerified),
    returnOwnerOtpVerified: Boolean(order.returnOwnerOtpVerified),
    deliveryPartner: order.deliveryPartner,
    timeline: order.timeline,
    confirmedDeliveredAt: order.confirmedDeliveredAt,
    confirmedReturnedAt: order.confirmedReturnedAt,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt
  };
}

// Direct Delivery Partner Signup (Immediate dashboard access, no Admin approval)
router.post('/register', async (req, res) => {
  try {
    const { name, email, password, phone, vehicleType, vehicleNumber, serviceArea } = req.body;

    if (!name || !email || !password || !phone) {
      return res.status(400).json({ error: 'Name, email, phone, and password are required.' });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const existingDelivery = await models.DeliveryAccount.findOne({ email: normalizedEmail });
    if (existingDelivery) {
      return res.status(400).json({ error: 'A Delivery Partner account with this email already exists.' });
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    const account = await models.DeliveryAccount.create({
      name: name.trim(),
      email: normalizedEmail,
      password: passwordHash,
      phone: phone.trim(),
      vehicleType: typeof vehicleType === 'string' ? vehicleType.trim() : '',
      vehicleNumber: typeof vehicleNumber === 'string' ? vehicleNumber.trim() : '',
      serviceArea: typeof serviceArea === 'string' ? serviceArea.trim() : '',
      role: 'delivery_partner',
      status: 'active',
      completedDeliveries: 0
    });

    const token = signToken(account);
    return res.status(201).json({
      token,
      user: sanitizeDeliveryAccount(account),
      message: 'Delivery Partner account created.'
    });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(400).json({ error: 'A Delivery Partner account with this email already exists.' });
    }
    return sendServerError(res, 'delivery:register', err, 'Delivery Partner registration failed.');
  }
});

// Separate Delivery Partner Login (Checks DeliveryAccount store only)
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const account = await models.DeliveryAccount.findOne({ email: normalizedEmail });
    if (!account) {
      return res.status(400).json({ error: 'Invalid Delivery Partner email or password.' });
    }

    const isMatch = await bcrypt.compare(password, account.password);
    if (!isMatch) {
      return res.status(400).json({ error: 'Invalid Delivery Partner email or password.' });
    }

    const token = signToken(account);
    return res.json({
      token,
      user: sanitizeDeliveryAccount(account)
    });
  } catch (err) {
    return sendServerError(res, 'delivery:login', err, 'Delivery Partner login failed.');
  }
});

// Get current Delivery Partner account
router.get('/me', authMiddleware, requireRole(['delivery_partner']), async (req, res) => {
  return res.json({ user: sanitizeDeliveryAccount(req.user) });
});

// Get available confirmed orders, partner's active delivery, and delivery history
router.get('/orders', authMiddleware, requireRole(['delivery_partner']), async (req, res) => {
  try {
    const allOrders = await models.BorrowRequest.find({});

    const availableOrders = allOrders
      .filter(
        (order) =>
          order.status === 'Confirmed' &&
          (!order.deliveryPartner || !order.deliveryPartner.partnerId)
      )
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .map(sanitizeAvailableOrder);

    const ownOrders = allOrders
      .filter(
        (order) =>
          order.deliveryPartner &&
          order.deliveryPartner.partnerId &&
          String(order.deliveryPartner.partnerId) === String(req.user._id)
      )
      .sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt))
      .map(sanitizeAssignedOrder);

    const activeOrder =
      ownOrders.find((order) => ACTIVE_DELIVERY_STATUSES.includes(order.status)) || null;
    const hasAnyActiveTask = ownOrders.some((order) =>
      [...ACTIVE_DELIVERY_STATUSES, 'Return Collected'].includes(order.status)
    );
    const returnOrders = ownOrders.filter((order) => RETURN_TASK_STATUSES.includes(order.status));
    const historyOrders = ownOrders.filter(
      (order) =>
        (!activeOrder || String(order._id) !== String(activeOrder._id)) &&
        !RETURN_TASK_STATUSES.includes(order.status)
    );

    return res.json({
      availableOrders,
      activeOrder,
      returnOrders,
      historyOrders,
      orders: ownOrders,
      hasActiveDelivery: hasAnyActiveTask
    });
  } catch (err) {
    return sendServerError(res, 'delivery:orders:list', err, 'Failed to retrieve delivery orders.');
  }
});

// Accept an available confirmed delivery order (atomic lock: 1 active delivery per partner, prevents double acceptance)
router.post('/orders/:id/accept', authMiddleware, requireRole(['delivery_partner']), async (req, res) => {
  try {
    const result = await models.BorrowRequest.runExclusive(async () => {
      const allOrders = await models.BorrowRequest.find({});

      const currentActive = allOrders.find(
        (order) =>
          order.deliveryPartner &&
          order.deliveryPartner.partnerId &&
          String(order.deliveryPartner.partnerId) === String(req.user._id) &&
          ([...ACTIVE_DELIVERY_STATUSES, 'Return Collected'].includes(order.status))
      );

      if (currentActive) {
        return {
          status: 409,
          body: {
            error: `You already have an active delivery ("${currentActive.itemTitle}"). Complete your current delivery before accepting another order.`
          }
        };
      }

      const targetOrder = allOrders.find((order) => String(order._id) === String(req.params.id));
      if (!targetOrder) {
        return {
          status: 404,
          body: { error: 'Delivery order not found.' }
        };
      }

      if (
        targetOrder.status !== 'Confirmed' ||
        (targetOrder.deliveryPartner && targetOrder.deliveryPartner.partnerId)
      ) {
        return {
          status: 409,
          body: { error: 'This delivery order is no longer available.' }
        };
      }

      const now = new Date().toISOString();
      const vehicleLabel = req.user.vehicleNumber
        ? `${req.user.vehicleType || 'Two-Wheeler'} (${req.user.vehicleNumber})`
        : (req.user.vehicleType || 'Two-Wheeler');

      const partnerInfo = {
        partnerId: req.user._id,
        name: req.user.name,
        phone: req.user.phone,
        vehicleType: vehicleLabel,
        assignedAt: now
      };

      const updatedTimeline = [
        ...(targetOrder.timeline || []),
        {
          status: 'Delivery Partner Assigned',
          timestamp: now,
          note: `Delivery partner ${req.user.name} (${req.user.phone}) accepted the delivery.`
        }
      ];

      const updated = await models.BorrowRequest.findOneAndUpdate(
        {
          _id: targetOrder._id,
          status: 'Confirmed',
          $or: [
            { 'deliveryPartner.partnerId': { $exists: false } },
            { 'deliveryPartner.partnerId': null },
            { 'deliveryPartner.partnerId': '' }
          ]
        },
        {
          deliveryPartner: partnerInfo,
          status: 'Delivery Partner Assigned',
          statusKey: 'delivery_assigned',
          timeline: updatedTimeline
        }
      );

      if (!updated) {
        return {
          status: 409,
          body: { error: 'This delivery order is no longer available.' }
        };
      }

      return { status: 200, updated, partnerInfo };
    });

    if (result.status !== 200) {
      return res.status(result.status).json(result.body);
    }

    const { updated, partnerInfo } = result;

    await Promise.all([
      models.Notification.create({
        recipient: updated.borrower,
        type: 'delivery_assigned',
        title: 'Delivery Partner Accepted',
        message: `${partnerInfo.name} accepted your delivery for "${updated.itemTitle}".`,
        link: '/orders',
        read: false
      }),
      models.Notification.create({
        recipient: updated.lender,
        type: 'delivery_assigned',
        title: 'Delivery Partner Heading for Pickup',
        message: `${partnerInfo.name} accepted delivery pickup for "${updated.itemTitle}".`,
        link: '/orders?tab=listings',
        read: false
      })
    ]);

    return res.json({
      order: sanitizeAssignedOrder(updated),
      message: `Delivery accepted for "${updated.itemTitle}".`
    });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({
        error: 'You already have an active delivery or another rider accepted this order simultaneously.'
      });
    }
    return sendServerError(res, 'delivery:orders:accept', err, 'Failed to accept delivery order.');
  }
});

// Update milestone status of partner's own assigned delivery (with two-hop return OTP verification)
router.patch('/orders/:id/status', authMiddleware, requireRole(['delivery_partner']), async (req, res) => {
  try {
    const { status, note, otp } = req.body;
    const outcome = await models.BorrowRequest.runExclusive(async () => {
      const order = await models.BorrowRequest.findById(req.params.id);

      if (!order) {
        return { status: 404, body: { error: 'Order not found.' } };
      }

      if (
        !order.deliveryPartner ||
        !order.deliveryPartner.partnerId ||
        String(order.deliveryPartner.partnerId) !== String(req.user._id)
      ) {
        return {
          status: 403,
          body: { error: 'Access denied. You can only update deliveries assigned to your account.' }
        };
      }

      const validNextByCurrent = {
        'Delivery Partner Assigned': ['Picked Up'],
        'Picked Up': ['Out for Delivery'],
        'Out for Delivery': ['Delivered'],
        'Return Requested': ['Return Collected'],
        'Return Collected': ['Returned']
      };

      const allowedNext = validNextByCurrent[order.status] || [];
      if (!allowedNext.includes(status)) {
        return {
          status: 400,
          body: { error: `Cannot move order from "${order.status}" to "${status}".` }
        };
      }

      const now = new Date().toISOString();
      const updateFields = {
        status
      };
      let defaultTimelineNote = `Delivery partner ${req.user.name} updated status to ${status}.`;

      if (status === 'Delivered') {
        if (order.deliveryOtp) {
          const check = await verifyOrderOtpWithThrottle({
            order,
            stepKey: 'delivery',
            expectedOtp: order.deliveryOtp,
            providedOtp: otp,
            invalidErrorMessage: 'Invalid or missing delivery verification OTP. Ask the customer for their 6-digit Delivery OTP.'
          });
          if (!check.ok) {
            return { status: check.status, body: check.body };
          }
          updateFields.otpVerificationGuard = check.nextGuardMap;
          updateFields.deliveryOtpVerified = true;
          updateFields.deliveryOtpVerifiedAt = now;
        }
        updateFields.statusKey = 'delivered';
        updateFields.confirmedDeliveredAt = now;
        updateFields.depositStatus = 'locked';
        updateFields.depositRefundStatus = 'held';
        if (order.deliveryOtp) {
          defaultTimelineNote = `Delivery OTP verified. Delivery partner ${req.user.name} marked order Delivered.`;
        }
      } else if (status === 'Picked Up') {
        updateFields.statusKey = 'picked_up';
      } else if (status === 'Out for Delivery') {
        updateFields.statusKey = 'out_for_delivery';
      } else if (status === 'Return Collected') {
        if (order.returnOtp) {
          const check = await verifyOrderOtpWithThrottle({
            order,
            stepKey: 'return_collect',
            expectedOtp: order.returnOtp,
            providedOtp: otp,
            invalidErrorMessage: 'Invalid or missing return verification OTP. Ask the renter for their 6-digit Return OTP.'
          });
          if (!check.ok) {
            return { status: check.status, body: check.body };
          }
          updateFields.otpVerificationGuard = check.nextGuardMap;
          updateFields.returnOtpVerified = true;
          updateFields.returnOtpVerifiedAt = now;
        }
        if (!order.returnOwnerOtp) {
          updateFields.returnOwnerOtp = generateSecureOtp(order.returnOtp || '');
          updateFields.returnOwnerOtpVerified = false;
        }
        updateFields.statusKey = 'return_collected';
        updateFields.returnStatus = 'collected';
        updateFields.returnCollectedAt = now;
        updateFields.depositStatus = 'locked';
        updateFields.depositRefundStatus = 'held';
        defaultTimelineNote = `Renter Return OTP verified. Delivery partner ${req.user.name} collected the item and is returning it to ${order.lenderName}.`;
      } else if (status === 'Returned') {
        const expectedOwnerOtp = order.returnOwnerOtp;
        if (!expectedOwnerOtp) {
          return {
            status: 400,
            body: {
              error: 'Owner handover OTP is missing on this return task. Ask support or re-check return status.'
            }
          };
        }
        const check = await verifyOrderOtpWithThrottle({
          order,
          stepKey: 'return_owner',
          expectedOtp: expectedOwnerOtp,
          providedOtp: otp,
          invalidErrorMessage: 'Invalid or missing Return-to-Owner OTP. Ask the item owner for their 6-digit Return-to-Owner OTP.'
        });
        if (!check.ok) {
          return { status: check.status, body: check.body };
        }
        updateFields.otpVerificationGuard = check.nextGuardMap;
        updateFields.returnOwnerOtpVerified = true;
        updateFields.returnOwnerOtpVerifiedAt = now;
        updateFields.returnedToOwnerAt = now;
        updateFields.statusKey = 'returned';
        updateFields.returnStatus = 'handed_to_owner';
        updateFields.depositStatus = 'locked';
        updateFields.depositRefundStatus = 'held';
        defaultTimelineNote = `Return-to-Owner OTP verified. Delivery partner ${req.user.name} handed item back to owner ${order.lenderName}. Waiting for owner receipt confirmation.`;
      }

      const updatedTimeline = [
        ...(order.timeline || []),
        {
          status,
          timestamp: now,
          note: note || defaultTimelineNote
        }
      ];
      updateFields.timeline = updatedTimeline;

      const updated = await models.BorrowRequest.findOneAndUpdate(
        {
          _id: order._id,
          status: order.status,
          'deliveryPartner.partnerId': String(req.user._id)
        },
        updateFields
      );

      if (!updated) {
        return {
          status: 409,
          body: { error: 'Order state changed concurrently. Please refresh and retry.' }
        };
      }

      if (status === 'Delivered') {
        await models.DeliveryAccount.updateOne(
          { _id: req.user._id },
          { $inc: { completedDeliveries: 1 } }
        );
      }

      return { status: 200, order, updated };
    });

    if (outcome.status !== 200) {
      return res.status(outcome.status).json(outcome.body);
    }

    const { order, updated } = outcome;
    const notifications = [];

    if (status === 'Return Collected') {
      notifications.push(
        models.Notification.create({
          recipient: order.borrower,
          type: 'return_collected',
          title: 'Return Collected by Delivery Partner',
          message: `Delivery partner ${req.user.name} collected "${order.itemTitle}" and is taking it back to ${order.lenderName}.`,
          link: '/orders',
          read: false
        }),
        models.Notification.create({
          recipient: order.lender,
          type: 'return_in_transit',
          title: 'Return Item On the Way Back',
          message: `Delivery partner ${req.user.name} collected "${order.itemTitle}" from the renter and is on the way back to you. Share your Demo Return-to-Owner OTP at handover.`,
          link: '/orders?tab=listings',
          read: false
        })
      );
    } else if (status === 'Returned') {
      notifications.push(
        models.Notification.create({
          recipient: order.borrower,
          type: 'item_returned_to_owner',
          title: 'Item Delivered Back to Owner',
          message: `Delivery partner ${req.user.name} handed "${order.itemTitle}" back to ${order.lenderName}. Waiting for owner final receipt confirmation.`,
          link: '/orders',
          read: false
        }),
        models.Notification.create({
          recipient: order.lender,
          type: 'return_handed_over',
          title: 'Item Returned — Confirm Final Receipt',
          message: `Delivery partner ${req.user.name} handed "${order.itemTitle}" back to you. Please confirm physical receipt in My Listed Items & Requests.`,
          link: '/orders?tab=listings',
          read: false
        })
      );
    } else {
      notifications.push(
        models.Notification.create({
          recipient: order.borrower,
          type: status === 'Delivered' ? 'item_delivered' : 'status_update',
          title: status === 'Delivered' ? 'Item Delivered!' : `Order Update: ${status}`,
          message: `Your rental order for "${order.itemTitle}" is now: ${status}.`,
          link: '/orders',
          read: false
        })
      );
    }

    await Promise.all(notifications);

    return res.json({
      order: sanitizeAssignedOrder(updated),
      message: `Delivery status updated to "${status}".`
    });
  } catch (err) {
    return sendServerError(res, 'delivery:orders:status', err, 'Failed to update delivery status.');
  }
});

export default router;
