import express from 'express';
import { models } from '../db.js';
import { authMiddleware, requireRole, STANDARD_USER_ROLES } from '../auth.js';
import { sendServerError } from '../utils/httpError.js';

const router = express.Router();

const UNRESOLVED_DISPUTE_STATUSES = ['Open', 'Awaiting Response', 'Under Review'];
const ALL_DISPUTE_STATUSES = ['Open', 'Awaiting Response', 'Under Review', 'Resolved', 'Rejected'];

function sanitizeEvidenceUrls(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((u) => (typeof u === 'string' ? u.trim() : ''))
    .filter((u) => u && (u.startsWith('/uploads/') || /^https?:\/\//i.test(u)))
    .slice(0, 6);
}

function buildResolutionGuidance(dispute, viewerId) {
  if (!dispute) return null;
  const isOwner = String(dispute.ownerId) === String(viewerId);
  const isClaimant = String(dispute.openedBy) === String(viewerId);
  const isUnresolved = UNRESOLVED_DISPUTE_STATUSES.includes(dispute.status);
  return {
    isUnresolved,
    depositLocked: isUnresolved,
    canCounter: isUnresolved,
    canAgree: isUnresolved && String(dispute.lastProposedBy) !== String(viewerId),
    canWithdrawClaim: isUnresolved && isClaimant,
    awaitingParty:
      !isUnresolved
        ? null
        : String(dispute.lastProposedBy) === String(dispute.ownerId)
          ? 'renter'
          : 'owner',
    depositPolicy:
      'Deposit stays locked until both parties mutually agree on a deduction or the claim is withdrawn. No automatic deduction or Admin override applies.'
  };
}

// List disputes for authenticated user (owner or renter only)
router.get('/', authMiddleware, requireRole(STANDARD_USER_ROLES), async (req, res) => {
  try {
    const all = await models.Dispute.find({});
    const mine = all
      .filter(
        (d) =>
          String(d.ownerId) === String(req.user._id) ||
          String(d.renterId) === String(req.user._id)
      )
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .map((d) => ({ ...d, resolutionGuidance: buildResolutionGuidance(d, req.user._id) }));

    return res.json({ disputes: mine });
  } catch (err) {
    return sendServerError(res, 'disputes:list', err, 'Failed to retrieve disputes.');
  }
});

// Get single dispute (only participating owner and renter)
router.get('/:id', authMiddleware, requireRole(STANDARD_USER_ROLES), async (req, res) => {
  try {
    const dispute = await models.Dispute.findById(req.params.id);
    if (!dispute) {
      return res.status(404).json({ error: 'Dispute not found.' });
    }

    const isParticipant =
      String(dispute.ownerId) === String(req.user._id) ||
      String(dispute.renterId) === String(req.user._id);

    if (!isParticipant) {
      return res.status(403).json({ error: 'Access denied. Only the involved owner and renter can view this dispute.' });
    }

    return res.json({
      dispute: {
        ...dispute,
        resolutionGuidance: buildResolutionGuidance(dispute, req.user._id)
      }
    });
  } catch (err) {
    return sendServerError(res, 'disputes:get', err, 'Failed to retrieve dispute.');
  }
});

// Raise a damage report / dispute (owner or renter involved in order)
router.post('/', authMiddleware, requireRole(STANDARD_USER_ROLES), async (req, res) => {
  try {
    const { orderId, issueType, description, evidencePhotos, proposedDeduction } = req.body || {};

    if (!orderId || typeof description !== 'string' || !description.trim()) {
      return res.status(400).json({ error: 'Order ID and a detailed damage/issue description are required.' });
    }

    const outcome = await models.BorrowRequest.runExclusive(() => models.Dispute.runExclusive(async () => {
      const order = await models.BorrowRequest.findById(orderId);
      if (!order) {
        return { status: 404, body: { error: 'Rental order not found.' } };
      }

      const isOwner = String(order.lender) === String(req.user._id);
      const isRenter = String(order.borrower) === String(req.user._id);
      if (!isOwner && !isRenter) {
        return {
          status: 403,
          body: { error: 'Access denied. Only the order owner or renter can raise a dispute.' }
        };
      }

      const effectiveDepositStatus =
        order.depositStatus ||
        (order.depositRefundStatus === 'refunded' || order.status === 'Deposit Refunded'
          ? 'released'
          : order.depositRefundStatus === 'held' || order.depositRefundStatus === 'pending_approval'
            ? 'locked'
            : 'pending');

      if (effectiveDepositStatus !== 'locked') {
        return {
          status: 400,
          body: { error: 'Disputes can only be raised while the security deposit is locked.' }
        };
      }

      const existingDisputes = await models.Dispute.find({ orderId: order._id });
      const activeExisting = existingDisputes.find((d) =>
        UNRESOLVED_DISPUTE_STATUSES.includes(d.status)
      );
      if (activeExisting) {
        return {
          status: 409,
          body: { error: 'An unresolved dispute already exists for this rental order.' }
        };
      }

      const depositTotal = Number(order.depositAmount) || 0;
      const deductionVal =
        proposedDeduction !== undefined && proposedDeduction !== null && proposedDeduction !== ''
          ? parseFloat(proposedDeduction)
          : 0;
      if (!Number.isFinite(deductionVal) || deductionVal < 0 || deductionVal > depositTotal) {
        return {
          status: 400,
          body: { error: `Proposed deduction must be between ₹0 and the locked deposit (₹${depositTotal}).` }
        };
      }

      const photos = sanitizeEvidenceUrls(evidencePhotos);
      const now = new Date().toISOString();
      const initialStatus = deductionVal > 0 || isOwner ? 'Awaiting Response' : 'Open';

      const dispute = await models.Dispute.create({
        orderId: order._id,
        itemId: order.item,
        itemTitle: order.itemTitle,
        ownerId: order.lender,
        ownerName: order.lenderName,
        renterId: order.borrower,
        renterName: order.borrowerName,
        openedBy: req.user._id,
        openedByRole: isOwner ? 'owner' : 'renter',
        issueType: typeof issueType === 'string' && issueType.trim() ? issueType.trim() : 'damage',
        description: description.trim(),
        evidencePhotos: photos,
        depositAmount: depositTotal,
        proposedDeduction: deductionVal,
        agreedDeduction: null,
        lastProposedBy: req.user._id,
        status: initialStatus,
        responses: [
          {
            responderId: req.user._id,
            responderName: req.user.name,
            responderRole: isOwner ? 'owner' : 'renter',
            action: 'opened',
            note: description.trim(),
            evidencePhotos: photos,
            proposedDeduction: deductionVal,
            timestamp: now
          }
        ]
      });

      await models.BorrowRequest.findByIdAndUpdate(order._id, {
        hasActiveDispute: true,
        activeDisputeId: dispute._id,
        disputeStatus: dispute.status,
        timeline: [
          ...(order.timeline || []),
          {
            status: 'Dispute Raised',
            timestamp: now,
            note: `${isOwner ? 'Owner' : 'Renter'} reported an issue (${dispute.issueType}). Proposed deduction: ₹${deductionVal}. Deposit stays locked until resolved.`
          }
        ]
      });

      return {
        status: 201,
        recipientId: isOwner ? order.borrower : order.lender,
        dispute,
        order
      };
    }));

    if (outcome.status !== 201) {
      return res.status(outcome.status).json(outcome.body);
    }

    await models.Notification.create({
      recipient: outcome.recipientId,
      type: 'dispute_raised',
      title: 'Damage / Issue Dispute Raised',
      message: `${req.user.name} opened a dispute for "${outcome.order.itemTitle}". Deposit remains locked until both parties resolve it.`,
      link: outcome.recipientId === outcome.order.lender ? '/orders?tab=listings' : '/orders',
      read: false
    });

    return res.status(201).json({
      dispute: outcome.dispute,
      message: 'Dispute submitted. The security deposit will remain locked until the dispute is resolved.'
    });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ error: 'An unresolved dispute already exists for this rental order.' });
    }
    return sendServerError(res, 'disputes:create', err, 'Failed to create dispute.');
  }
});

// Respond to a dispute (agree on deduction, disagree/keep under review, counter-propose, or withdraw/reject claim)
router.post('/:id/respond', authMiddleware, requireRole(STANDARD_USER_ROLES), async (req, res) => {
  try {
    const { decision, responseNote, evidencePhotos, counterDeduction } = req.body || {};
    if (!['agree', 'disagree', 'counter', 'reject_claim'].includes(decision)) {
      return res.status(400).json({
        error: 'decision must be "agree", "disagree", "counter", or "reject_claim".'
      });
    }

    const outcome = await models.BorrowRequest.runExclusive(() => models.Dispute.runExclusive(async () => {
      const dispute = await models.Dispute.findById(req.params.id);
      if (!dispute) {
        return { status: 404, body: { error: 'Dispute not found.' } };
      }

      const isOwner = String(dispute.ownerId) === String(req.user._id);
      const isRenter = String(dispute.renterId) === String(req.user._id);
      if (!isOwner && !isRenter) {
        return {
          status: 403,
          body: { error: 'Access denied. Only the involved owner or renter can respond to this dispute.' }
        };
      }

      if (!UNRESOLVED_DISPUTE_STATUSES.includes(dispute.status)) {
        return {
          status: 400,
          body: { error: `This dispute is already "${dispute.status}" and cannot be modified.` }
        };
      }

      const order = await models.BorrowRequest.findById(dispute.orderId);
      if (!order) {
        return { status: 404, body: { error: 'Associated rental order not found.' } };
      }

      const now = new Date().toISOString();
      const photos = sanitizeEvidenceUrls(evidencePhotos);
      const depositTotal = Number(order.depositAmount) || 0;
      const roleLabel = isOwner ? 'owner' : 'renter';

      let nextStatus = dispute.status;
      let nextProposed = Number(dispute.proposedDeduction) || 0;
      let nextLastProposedBy = dispute.lastProposedBy;
      let nextAgreedDeduction = dispute.agreedDeduction;
      let nextDisagreementCount = Number(dispute.disagreementCount) || 0;
      let hasActiveDispute = true;

      if (decision === 'agree') {
        if (String(dispute.lastProposedBy) === String(req.user._id)) {
          return {
            status: 400,
            body: { error: 'Only the other party can agree to your proposed deduction amount.' }
          };
        }
        nextStatus = 'Resolved';
        nextAgreedDeduction = nextProposed;
        hasActiveDispute = false;
      } else if (decision === 'reject_claim') {
        const isClaimant = String(dispute.openedBy) === String(req.user._id);
        if (!isClaimant) {
          return {
            status: 403,
            body: { error: 'Only the party who opened this dispute claim can withdraw or cancel it.' }
          };
        }
        nextStatus = 'Rejected';
        nextAgreedDeduction = 0;
        hasActiveDispute = false;
      } else if (decision === 'counter') {
        const counterVal = parseFloat(counterDeduction);
        if (!Number.isFinite(counterVal) || counterVal < 0 || counterVal > depositTotal) {
          return {
            status: 400,
            body: { error: `Counter-proposed deduction must be between ₹0 and ₹${depositTotal}.` }
          };
        }
        nextProposed = counterVal;
        nextLastProposedBy = req.user._id;
        nextStatus = 'Awaiting Response';
        hasActiveDispute = true;
      } else {
        // 'disagree': stays unresolved under review; both parties can still counter-offer, agree, or withdraw claim without any Admin override
        nextDisagreementCount += 1;
        nextStatus = 'Under Review';
        hasActiveDispute = true;
      }

      const noteText =
        typeof responseNote === 'string' && responseNote.trim()
          ? responseNote.trim()
          : decision === 'agree'
            ? `Agreed to deduction of ₹${nextAgreedDeduction}.`
            : decision === 'reject_claim'
              ? 'Claim withdrawn / rejected.'
              : decision === 'counter'
                ? `Counter-proposed deduction of ₹${nextProposed}.`
                : 'Disagreed with claim; dispute remains Under Review (counter-offer or withdrawal available).';

      const updatedResponses = [
        ...(dispute.responses || []),
        {
          responderId: req.user._id,
          responderName: req.user.name,
          responderRole: roleLabel,
          action: decision,
          note: noteText,
          evidencePhotos: photos,
          proposedDeduction: nextProposed,
          timestamp: now
        }
      ];

      const updatedDispute = await models.Dispute.findOneAndUpdate(
        {
          _id: dispute._id,
          status: { $in: UNRESOLVED_DISPUTE_STATUSES }
        },
        {
          status: nextStatus,
          proposedDeduction: nextProposed,
          lastProposedBy: nextLastProposedBy,
          agreedDeduction: nextAgreedDeduction,
          disagreementCount: nextDisagreementCount,
          ...(nextStatus === 'Under Review' && !dispute.escalatedAt ? { escalatedAt: now } : {}),
          responses: updatedResponses,
          ...(nextStatus === 'Resolved' || nextStatus === 'Rejected' ? { resolvedAt: now } : {})
        }
      );

      if (!updatedDispute) {
        return {
          status: 409,
          body: { error: 'This dispute was updated concurrently and can no longer be modified.' }
        };
      }

      await models.BorrowRequest.findByIdAndUpdate(order._id, {
        hasActiveDispute,
        disputeStatus: nextStatus,
        ...(nextStatus === 'Resolved' ? { agreedDeduction: nextAgreedDeduction } : {}),
        ...(nextStatus === 'Rejected' ? { agreedDeduction: 0 } : {}),
        timeline: [
          ...(order.timeline || []),
          {
            status: `Dispute ${nextStatus}`,
            timestamp: now,
            note: `${req.user.name} (${roleLabel}): ${noteText}`
          }
        ]
      });

      return {
        status: 200,
        recipientId: isOwner ? dispute.renterId : dispute.ownerId,
        updatedDispute,
        order
      };
    }));

    if (outcome.status !== 200) {
      return res.status(outcome.status).json(outcome.body);
    }

    await models.Notification.create({
      recipient: outcome.recipientId,
      type: 'dispute_response',
      title: `Dispute Update: ${outcome.updatedDispute.status}`,
      message: `${req.user.name} responded on the dispute for "${outcome.order.itemTitle}" (${outcome.updatedDispute.status}).`,
      link: outcome.recipientId === outcome.order.lender ? '/orders?tab=listings' : '/orders',
      read: false
    });

    return res.json({
      dispute: {
        ...outcome.updatedDispute,
        resolutionGuidance: buildResolutionGuidance(outcome.updatedDispute, req.user._id)
      },
      message: `Dispute updated to "${outcome.updatedDispute.status}".`
    });
  } catch (err) {
    return sendServerError(res, 'disputes:respond', err, 'Failed to respond to dispute.');
  }
});

export { ALL_DISPUTE_STATUSES, UNRESOLVED_DISPUTE_STATUSES };
export default router;
