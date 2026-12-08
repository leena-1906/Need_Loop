import React, { useState, useEffect } from 'react';
import {
  Camera,
  AlertTriangle,
  KeyRound,
  Star,
  Clock,
  CheckCircle2,
  Upload
} from 'lucide-react';
import { api } from '../../services/api';
import { resolveMediaUrl } from '../../utils/media';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { BorrowRequest, DisputeItem, Review } from '../../types';

interface OrderTrustSafetyPanelProps {
  order: BorrowRequest;
  viewerRole: 'renter' | 'owner';
  dispute?: DisputeItem | null;
  onRefresh: () => void;
  onNotice: (msg: string) => void;
}

export const OrderTrustSafetyPanel: React.FC<OrderTrustSafetyPanelProps> = ({
  order,
  viewerRole,
  dispute,
  onRefresh,
  onNotice
}) => {
  const { user } = useAuth();
  const toast = useToast();
  const [expanded, setExpanded] = useState(
    Boolean(dispute && ['Open', 'Awaiting Response', 'Under Review'].includes(dispute.status)) ||
      Boolean(order.lateReturnSummary?.isOverdue)
  );
  const [uploadingStage, setUploadingStage] = useState<string | null>(null);
  const [showDisputeForm, setShowDisputeForm] = useState(false);
  const [disputeDesc, setDisputeDesc] = useState('');
  const [disputeType, setDisputeType] = useState<'damage' | 'missing_parts' | 'mismatch' | 'other'>('damage');
  const [proposedDeduction, setProposedDeduction] = useState('0');
  const [disputePhotos, setDisputePhotos] = useState<string[]>([]);
  const [submittingDispute, setSubmittingDispute] = useState(false);

  const [respondNote, setRespondNote] = useState('');
  const [counterAmount, setCounterAmount] = useState('');
  const [respondPhotos, setRespondPhotos] = useState<string[]>([]);
  const [responding, setResponding] = useState(false);

  const [reviewRating, setReviewRating] = useState<number>(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewSubmitted, setReviewSubmitted] = useState(false);
  const [submittingReview, setSubmittingReview] = useState(false);

  const isCompletedForReviewCheck =
    order.status === 'Deposit Refunded' ||
    (order.returnStatus === 'confirmed' && order.rentalPaymentStatus === 'completed');

  useEffect(() => {
    let active = true;
    if (!isCompletedForReviewCheck || !user?._id) {
      setReviewSubmitted(false);
      return;
    }
    api
      .get<{ reviews?: Review[] }>(`/community/reviews?orderId=${encodeURIComponent(order._id)}`)
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res?.reviews) ? res.reviews : [];
        const hasOwnReview = list.some(
          (r) => r && typeof r.author === 'string' && String(r.author) === String(user._id)
        );
        setReviewSubmitted(hasOwnReview);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [order._id, isCompletedForReviewCheck, user?._id]);

  const photos = order.conditionPhotos || {
    before_delivery: [],
    delivery_received: [],
    return_renter: [],
    return_owner: []
  };

  const beforePhotos = [...(photos.before_delivery || []), ...(photos.delivery_received || [])];
  const afterPhotos = [...(photos.return_renter || []), ...(photos.return_owner || [])];

  const canUploadBefore =
    viewerRole === 'owner' &&
    ['Confirmed', 'Delivery Partner Assigned', 'Picked Up', 'Out for Delivery', 'Request Pending', 'Awaiting Demo Payment'].includes(
      order.status
    );
  const canUploadDeliveryReceived =
    viewerRole === 'renter' && ['Delivered', 'active', 'Return Requested', 'Return Collected'].includes(order.status);
  const canUploadReturn =
    ['Delivered', 'active', 'Return Requested', 'Return Collected', 'Returned', 'Return Confirmed'].includes(order.status);

  const isCompletedForReview = ['Return Confirmed', 'Deposit Refunded', 'returned'].includes(order.status);
  const isDepositLocked =
    order.depositStatus === 'locked' ||
    ['Confirmed', 'Delivery Partner Assigned', 'Picked Up', 'Out for Delivery', 'Delivered', 'Return Requested', 'Return Collected', 'Returned', 'Return Confirmed'].includes(
      order.status
    );

  const handleConditionUpload = async (
    stage: 'before_delivery' | 'delivery_received' | 'return_renter' | 'return_owner',
    fileList: FileList | null
  ) => {
    if (!fileList || fileList.length === 0) return;
    setUploadingStage(stage);
    try {
      const uploadedUrls: string[] = [];
      for (const file of Array.from(fileList).slice(0, 4)) {
        const up = await api.uploadImage(file);
        uploadedUrls.push(up.url);
      }
      await api.post(`/requests/${order._id}/condition-photos`, {
        stage,
        photos: uploadedUrls
      });
      onNotice('Condition photo(s) uploaded with timestamp.');
      onRefresh();
    } catch (err: any) {
      toast.error(err.message || 'Condition photo upload failed.');
    } finally {
      setUploadingStage(null);
    }
  };

  const handleEvidenceFile = async (
    fileList: FileList | null,
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    if (!fileList || fileList.length === 0) return;
    try {
      const urls: string[] = [];
      for (const file of Array.from(fileList).slice(0, 4)) {
        const res = await api.uploadImage(file);
        urls.push(res.url);
      }
      setter((prev) => [...prev, ...urls]);
    } catch (err: any) {
      toast.error(err.message || 'Evidence upload failed.');
    }
  };

  const handleOpenDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disputeDesc.trim()) return;
    setSubmittingDispute(true);
    try {
      await api.post('/disputes', {
        orderId: order._id,
        issueType: disputeType,
        description: disputeDesc.trim(),
        evidencePhotos: disputePhotos,
        proposedDeduction: Number(proposedDeduction) || 0
      });
      setShowDisputeForm(false);
      setDisputeDesc('');
      setDisputePhotos([]);
      onNotice('Damage / condition dispute submitted. Deposit remains locked until resolved.');
      onRefresh();
    } catch (err: any) {
      toast.error(err.message || 'Failed to submit dispute.');
    } finally {
      setSubmittingDispute(false);
    }
  };

  const handleDisputeRespond = async (decision: 'agree' | 'disagree' | 'counter' | 'reject_claim') => {
    if (!dispute) return;
    setResponding(true);
    try {
      await api.post(`/disputes/${dispute._id}/respond`, {
        decision,
        responseNote: respondNote.trim(),
        evidencePhotos: respondPhotos,
        ...(decision === 'counter' ? { counterDeduction: Number(counterAmount) || 0 } : {})
      });
      setRespondNote('');
      setRespondPhotos([]);
      setCounterAmount('');
      onNotice(`Dispute updated (${decision}).`);
      onRefresh();
    } catch (err: any) {
      toast.error(err.message || 'Failed to respond to dispute.');
    } finally {
      setResponding(false);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingReview(true);
    try {
      await api.post('/community/reviews', {
        orderId: order._id,
        rating: reviewRating,
        comment: reviewComment.trim()
      });
      setReviewSubmitted(true);
      setReviewComment('');
      onNotice('Review submitted!');
      onRefresh();
    } catch (err: any) {
      toast.error(err.message || 'Failed to submit review.');
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <div className="space-y-2.5 pt-2 border-t border-th-border">
      {/* Always-visible Renter & Owner OTP Strips */}
      {viewerRole === 'renter' &&
        order.deliveryOtp &&
        ['Confirmed', 'Delivery Partner Assigned', 'Picked Up', 'Out for Delivery'].includes(order.status) && (
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/35 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <KeyRound size={15} className="text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span className="text-th-text-secondary">
                <strong className="text-th-text">Demo Delivery OTP:</strong> Share with the delivery partner upon receiving the item
              </span>
            </div>
            <span className="px-3 py-1 rounded-lg bg-th-surface border border-emerald-300 dark:border-emerald-500/40 font-mono font-extrabold text-emerald-700 dark:text-emerald-300 tracking-widest">
              {order.deliveryOtp}
            </span>
          </div>
        )}

      {viewerRole === 'renter' && order.returnOtp && order.status === 'Return Requested' && (
        <div className="p-3 rounded-xl bg-th-accent-soft border border-th-accent-border flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <KeyRound size={15} className="text-th-accent-text shrink-0" />
            <span className="text-th-text-secondary">
              <strong className="text-th-text">Demo Return OTP:</strong> Share with your delivery partner when they collect the item from you
            </span>
          </div>
          <span className="px-3 py-1 rounded-lg bg-th-surface border border-th-accent-border font-mono font-extrabold text-th-accent-text tracking-widest">
            {order.returnOtp}
          </span>
        </div>
      )}

      {viewerRole === 'renter' && order.status === 'Return Collected' && (
        <div className="p-3 rounded-xl bg-th-accent-soft border border-th-accent-border flex items-center gap-2 text-xs text-th-text-secondary">
          <KeyRound size={15} className="text-th-accent-text shrink-0" />
          <span>
            <strong className="text-th-text">Return Collected:</strong> Delivery partner verified your Return OTP and is taking the item back to the owner.
          </span>
        </div>
      )}

      {viewerRole === 'owner' && order.returnOwnerOtp && ['Return Requested', 'Return Collected'].includes(order.status) && (
        <div className="p-3 rounded-xl bg-sky-50 dark:bg-sky-500/15 border border-sky-200 dark:border-sky-500/35 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <KeyRound size={15} className="text-sky-700 dark:text-sky-300 shrink-0" />
            <span className="text-th-text-secondary">
              <strong className="text-th-text">Demo Return-to-Owner OTP:</strong> Share with the delivery partner when they hand the item back to you
            </span>
          </div>
          <span className="px-3 py-1 rounded-lg bg-th-surface border border-sky-300 dark:border-sky-500/40 font-mono font-extrabold text-sky-700 dark:text-sky-300 tracking-widest">
            {order.returnOwnerOtp}
          </span>
        </div>
      )}

      {order.lateReturnSummary?.isOverdue && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-700 dark:text-rose-300">
          <div className="flex items-center gap-2">
            <Clock size={14} className="shrink-0" />
            <span>
              <strong>Overdue by {order.lateReturnSummary.overdueHours}h</strong>
              {order.lateReturnSummary.policyConfigured
                ? ` · Late fee: ₹${order.lateReturnSummary.lateFee} (₹${order.lateReturnSummary.lateFeePerDay}/day after ${order.lateReturnSummary.graceHours}h grace)`
                : ' · Overdue (no late fee policy configured by owner)'}
            </span>
          </div>
        </div>
      )}

      {/* Toggle Button for Condition Photos, Disputes, & Reviews */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="text-[11px] font-semibold text-th-text-secondary hover:text-th-accent-text flex items-center gap-1.5 cursor-pointer"
        >
          <Camera size={13} className="text-th-accent-text" />
          <span>
            {expanded ? 'Hide Trust & Safety Details' : 'Condition Photos, Disputes & Reviews'}
            {beforePhotos.length + afterPhotos.length > 0
              ? ` (${beforePhotos.length} before / ${afterPhotos.length} after)`
              : ''}
            {dispute ? ` · Dispute: ${dispute.status}` : ''}
          </span>
        </button>

        {!dispute && isDepositLocked && order.status !== 'Deposit Refunded' && (
          <button
            type="button"
            onClick={() => {
              setExpanded(true);
              setShowDisputeForm((prev) => !prev);
            }}
            className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline flex items-center gap-1 cursor-pointer"
          >
            <AlertTriangle size={12} />
            <span>{viewerRole === 'owner' ? 'Report Damage / Claim' : 'Report Issue'}</span>
          </button>
        )}
      </div>

      {expanded && (
        <div className="p-3.5 rounded-2xl bg-th-elevated/60 border border-th-border space-y-4 text-xs">
          {/* 1. Before & After Condition Photos Comparison */}
          <div className="space-y-2.5">
            <h4 className="font-heading font-bold text-th-text text-xs flex items-center gap-1.5">
              <Camera size={13} className="text-th-accent-text" />
              <span>Before & After Item Condition Photos</span>
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Before Photos */}
              <div className="p-3 rounded-xl bg-th-surface border border-th-border space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-th-text-secondary">Before Rental / At Delivery</span>
                  <div className="flex items-center gap-1.5">
                    {canUploadBefore && (
                      <label className="px-2 py-1 rounded-lg bg-th-elevated border border-th-border text-[10px] text-th-accent-text font-semibold cursor-pointer hover:border-th-accent-border">
                        {uploadingStage === 'before_delivery' ? 'Uploading...' : '+ Owner Before Photo'}
                        <input
                          type="file"
                          accept="image/jpeg,image/jpg,image/png,image/webp,image/gif"
                          className="hidden"
                          onChange={(e) => handleConditionUpload('before_delivery', e.target.files)}
                        />
                      </label>
                    )}
                    {canUploadDeliveryReceived && (
                      <label className="px-2 py-1 rounded-lg bg-th-elevated border border-th-border text-[10px] text-th-accent-text font-semibold cursor-pointer hover:border-th-accent-border">
                        {uploadingStage === 'delivery_received' ? 'Uploading...' : '+ Renter Received Photo'}
                        <input
                          type="file"
                          accept="image/jpeg,image/jpg,image/png,image/webp,image/gif"
                          className="hidden"
                          onChange={(e) => handleConditionUpload('delivery_received', e.target.files)}
                        />
                      </label>
                    )}
                  </div>
                </div>

                {beforePhotos.length === 0 ? (
                  <p className="text-[11px] text-th-text-muted">No pre-rental condition photos uploaded yet.</p>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    {beforePhotos.map((p, idx) => (
                      <div key={idx} className="space-y-0.5">
                        <img
                          src={resolveMediaUrl(p.url)}
                          alt="Before condition"
                          className="w-full h-16 object-cover rounded-lg border border-th-border"
                        />
                        <p className="text-[9px] text-th-text-muted truncate">
                          {new Date(p.uploadedAt).toLocaleDateString()}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* After Photos */}
              <div className="p-3 rounded-xl bg-th-surface border border-th-border space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-th-text-secondary">At Return / After Rental</span>
                  {canUploadReturn && (
                    <label className="px-2 py-1 rounded-lg bg-th-elevated border border-th-border text-[10px] text-th-accent-text font-semibold cursor-pointer hover:border-th-accent-border">
                      {uploadingStage === (viewerRole === 'owner' ? 'return_owner' : 'return_renter')
                        ? 'Uploading...'
                        : `+ ${viewerRole === 'owner' ? 'Owner Return' : 'Renter Return'} Photo`}
                      <input
                        type="file"
                        accept="image/jpeg,image/jpg,image/png,image/webp,image/gif"
                        className="hidden"
                        onChange={(e) =>
                          handleConditionUpload(
                            viewerRole === 'owner' ? 'return_owner' : 'return_renter',
                            e.target.files
                          )
                        }
                      />
                    </label>
                  )}
                </div>

                {afterPhotos.length === 0 ? (
                  <p className="text-[11px] text-th-text-muted">No return-condition photos uploaded yet.</p>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    {afterPhotos.map((p, idx) => (
                      <div key={idx} className="space-y-0.5">
                        <img
                          src={resolveMediaUrl(p.url)}
                          alt="Return condition"
                          className="w-full h-16 object-cover rounded-lg border border-th-border"
                        />
                        <p className="text-[9px] text-th-text-muted truncate">
                          {new Date(p.uploadedAt).toLocaleDateString()}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 2. Damage Report / Dispute Form */}
          {showDisputeForm && !dispute && (
            <form onSubmit={handleOpenDispute} className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/35 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-heading font-bold text-rose-700 dark:text-rose-300">Open Damage / Condition Dispute</span>
                <button
                  type="button"
                  onClick={() => setShowDisputeForm(false)}
                  className="text-th-text-muted hover:text-th-text cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] text-th-text-secondary mb-1">Issue Type</label>
                  <select
                    value={disputeType}
                    onChange={(e) => setDisputeType(e.target.value as any)}
                    className="w-full p-2 bg-th-surface border border-th-border rounded-lg text-xs text-th-text"
                  >
                    <option value="damage">Damaged Item</option>
                    <option value="missing_parts">Missing Parts / Accessories</option>
                    <option value="mismatch">Condition Mismatch</option>
                    <option value="other">Other Issue</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] text-th-text-secondary mb-1">
                    Proposed Deposit Deduction (₹ max {order.depositAmount})
                  </label>
                  <input
                    type="number"
                    min="0"
                    max={order.depositAmount}
                    value={proposedDeduction}
                    onChange={(e) => setProposedDeduction(e.target.value)}
                    className="w-full p-2 bg-th-surface border border-th-border rounded-lg text-xs text-th-text font-mono"
                  />
                </div>
              </div>

              <textarea
                rows={2}
                required
                value={disputeDesc}
                onChange={(e) => setDisputeDesc(e.target.value)}
                placeholder="Describe the damage or condition issue clearly..."
                className="w-full p-2 bg-th-surface border border-th-border rounded-lg text-xs text-th-text placeholder-th-text-muted"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-th-surface border border-th-border text-[11px] text-th-text-secondary cursor-pointer">
                  <Upload size={12} className="text-th-accent-text" />
                  <span>Upload Evidence ({disputePhotos.length})</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/jpg,image/png,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => handleEvidenceFile(e.target.files, setDisputePhotos)}
                  />
                </label>

                <button
                  type="submit"
                  disabled={submittingDispute}
                  className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs cursor-pointer disabled:opacity-50"
                >
                  {submittingDispute ? 'Submitting...' : 'Submit Dispute'}
                </button>
              </div>
            </form>
          )}

          {/* 3. Active / Past Dispute Display & Resolution */}
          {dispute && (
            <div className="p-3.5 rounded-xl bg-th-surface border border-rose-200 dark:border-rose-500/35 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertTriangle size={14} className="text-rose-600 dark:text-rose-400" />
                  <span className="font-heading font-bold text-th-text">
                    Damage / Condition Dispute ({dispute.issueType})
                  </span>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-rose-50 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/35">
                  {dispute.status}
                </span>
              </div>

              <p className="text-xs text-th-text-secondary">{dispute.description}</p>
              <p className="text-[11px] font-mono text-th-accent-text font-semibold">
                Proposed deduction: ₹{dispute.proposedDeduction} of ₹{dispute.depositAmount} deposit
                {dispute.agreedDeduction !== null ? ` · Agreed: ₹${dispute.agreedDeduction}` : ''}
              </p>

              {dispute.evidencePhotos && dispute.evidencePhotos.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {dispute.evidencePhotos.map((url, idx) => (
                    <img
                      key={idx}
                      src={resolveMediaUrl(url)}
                      alt="Dispute evidence"
                      className="w-16 h-16 object-cover rounded-lg border border-th-border"
                    />
                  ))}
                </div>
              )}

              {dispute.responses && dispute.responses.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-th-border">
                  {dispute.responses.map((resp, idx) => (
                    <div key={idx} className="text-[11px] text-th-text-secondary">
                      <strong className="text-th-text">{resp.responderName}</strong> ({resp.responderRole} · {resp.action}):{' '}
                      {resp.note}
                    </div>
                  ))}
                </div>
              )}

              {['Open', 'Awaiting Response', 'Under Review'].includes(dispute.status) && (
                <div className="space-y-2 pt-2 border-t border-th-border">
                  <input
                    type="text"
                    value={respondNote}
                    onChange={(e) => setRespondNote(e.target.value)}
                    placeholder="Add response note or explanation..."
                    className="w-full p-2 bg-th-elevated border border-th-border rounded-lg text-xs text-th-text placeholder-th-text-muted"
                  />

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-th-elevated border border-th-border text-[10px] text-th-text-secondary cursor-pointer">
                      <Upload size={11} className="text-th-accent-text" />
                      <span>Evidence ({respondPhotos.length})</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/jpg,image/png,image/webp,image/gif"
                        className="hidden"
                        onChange={(e) => handleEvidenceFile(e.target.files, setRespondPhotos)}
                      />
                    </label>

                    {(dispute.resolutionGuidance?.canAgree ?? String(dispute.lastProposedBy) !== String(user?._id)) && (
                      <button
                        type="button"
                        disabled={responding}
                        onClick={() => handleDisputeRespond('agree')}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] cursor-pointer disabled:opacity-50"
                      >
                        Agree ₹{dispute.proposedDeduction} Deduction
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={responding}
                      onClick={() => handleDisputeRespond('disagree')}
                      className="px-3 py-1.5 rounded-lg bg-th-elevated border border-rose-300 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 font-semibold text-[11px] cursor-pointer disabled:opacity-50"
                    >
                      Disagree (Keep Locked)
                    </button>

                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min="0"
                        max={dispute.depositAmount}
                        value={counterAmount}
                        onChange={(e) => setCounterAmount(e.target.value)}
                        placeholder="₹ Counter"
                        className="w-20 p-1.5 bg-th-elevated border border-th-border rounded-lg text-[11px] text-th-text font-mono"
                      />
                      <button
                        type="button"
                        disabled={responding || counterAmount === ''}
                        onClick={() => handleDisputeRespond('counter')}
                        className="px-2.5 py-1.5 rounded-lg bg-th-accent hover:bg-th-accent-hover text-white font-semibold text-[11px] cursor-pointer disabled:opacity-40"
                      >
                        Counter
                      </button>
                    </div>

                    {(dispute.resolutionGuidance?.canWithdrawClaim ?? String(dispute.openedBy) === String(user?._id)) && (
                      <button
                        type="button"
                        disabled={responding}
                        onClick={() => handleDisputeRespond('reject_claim')}
                        className="px-2.5 py-1.5 rounded-lg bg-th-elevated border border-th-border text-th-text-secondary hover:text-th-text text-[11px] cursor-pointer"
                      >
                        Withdraw Claim
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 4. Two-Way Ratings & Reviews (Completed Rentals Only) */}
          {isCompletedForReview && (
            <div className="p-3 rounded-xl bg-th-surface border border-th-border space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-heading font-bold text-th-text flex items-center gap-1.5">
                  <Star size={13} className="text-amber-500 fill-amber-500" />
                  <span>{viewerRole === 'renter' ? 'Rate & Review Owner' : 'Rate & Review Renter'}</span>
                </span>
              </div>

              {reviewSubmitted ? (
                <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 text-xs font-semibold">
                  <CheckCircle2 size={14} />
                  <span>Thank you! Your review has been published.</span>
                </div>
              ) : (
                <form onSubmit={handleReviewSubmit} className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={reviewRating}
                    onChange={(e) => setReviewRating(Number(e.target.value))}
                    className="px-2.5 py-1.5 bg-th-elevated border border-th-border rounded-lg text-xs text-amber-600 dark:text-amber-400 font-bold"
                  >
                    {[5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={n}>
                        {n} ★
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder="Write a brief review of this rental experience..."
                    className="flex-1 px-3 py-1.5 bg-th-elevated border border-th-border rounded-lg text-xs text-th-text placeholder-th-text-muted"
                  />
                  <button
                    type="submit"
                    disabled={submittingReview}
                    className="px-4 py-1.5 rounded-lg bg-th-accent hover:bg-th-accent-hover text-white font-bold text-xs cursor-pointer disabled:opacity-50"
                  >
                    {submittingReview ? 'Saving...' : 'Submit Review'}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
