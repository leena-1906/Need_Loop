import React from 'react';
import { Phone, PhoneOff, Video } from 'lucide-react';
import { useCall } from '../../context/CallContext';

export const IncomingCallDialog: React.FC = () => {
  const { callState, incomingCaller, callType, acceptCall, rejectCall } = useCall();

  if (callState !== 'incoming' || !incomingCaller) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Incoming ${callType} call from ${incomingCaller.name}`}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-md animate-fadeIn"
    >
      <div className="relative w-full max-w-sm p-6 text-center bg-th-surface border border-th-accent-border rounded-3xl shadow-2xl overflow-hidden text-th-text">
        {/* Animated Background Rings */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-20">
          <div className="w-48 h-48 rounded-full border border-th-accent animate-ping" />
          <div className="w-32 h-32 rounded-full border border-emerald-500 animate-pulse" />
        </div>

        {/* Caller Avatar */}
        <div className="relative mx-auto w-24 h-24 mb-4">
          <img
            src={incomingCaller.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=400&q=80'}
            alt={incomingCaller.name}
            className="w-24 h-24 rounded-full object-cover border-4 border-th-accent shadow-lg"
          />
          <div className="absolute -bottom-1 -right-1 p-2 bg-th-surface rounded-full border border-th-border text-th-accent-text">
            {callType === 'video' ? <Video size={16} /> : <Phone size={16} />}
          </div>
        </div>

        {/* Caller Details */}
        <h3 className="font-heading font-bold text-xl text-th-text">
          {incomingCaller.name}
        </h3>
        <p className="text-xs text-th-accent-text font-medium mt-1 uppercase tracking-wider">
          Incoming {callType === 'video' ? 'Video' : 'Voice'} Call...
        </p>
        <p className="text-xs text-th-text-muted mt-2">
          NeedLoop WebRTC Peer Connection
        </p>

        {/* Action Controls */}
        <div className="flex items-center justify-center gap-6 mt-6">
          <button
            type="button"
            onClick={() => rejectCall('Call declined by user')}
            aria-label={`Decline call from ${incomingCaller.name}`}
            className="flex flex-col items-center gap-1.5 group cursor-pointer"
          >
            <div className="w-14 h-14 rounded-full bg-rose-500/15 border border-rose-500/40 flex items-center justify-center text-rose-600 dark:text-rose-400 group-hover:bg-rose-600 group-hover:text-white transition-all transform group-hover:scale-110 shadow-lg">
              <PhoneOff size={24} />
            </div>
            <span className="text-xs text-th-text-secondary">Decline</span>
          </button>

          <button
            type="button"
            onClick={acceptCall}
            aria-label={`Accept call from ${incomingCaller.name}`}
            className="flex flex-col items-center gap-1.5 group cursor-pointer"
          >
            <div className="w-14 h-14 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center transition-all transform group-hover:scale-110 shadow-lg font-bold animate-bounce">
              <Phone size={24} />
            </div>
            <span className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold">Accept</span>
          </button>
        </div>
      </div>
    </div>
  );
};
