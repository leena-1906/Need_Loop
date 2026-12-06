import React, { useRef, useEffect } from 'react';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  PhoneOff,
  Maximize2,
  Minimize2,
  ShieldCheck,
  AlertCircle
} from 'lucide-react';
import { useCall } from '../../context/CallContext';

export const CallModal: React.FC = () => {
  const {
    callState,
    callType,
    remotePeer,
    isMuted,
    isVideoEnabled,
    callDuration,
    localStream,
    remoteStream,
    permissionNotice,
    errorMessage,
    endCall,
    toggleMute,
    toggleVideo
  } = useCall();

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const [isExpanded, setIsExpanded] = React.useState(false);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  if (callState === 'idle' || callState === 'incoming') return null;

  const formatDuration = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const s = sec % 60;
    return `${mins.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div
      role="dialog"
      aria-modal={isExpanded}
      aria-label={`Call with ${remotePeer?.name || 'Peer'}`}
      className={`fixed z-50 transition-all duration-300 ${
        isExpanded
          ? 'inset-0 p-4 md:p-8 bg-th-canvas/95 backdrop-blur-xl flex flex-col'
          : 'bottom-20 lg:bottom-6 right-4 sm:right-6 w-96 max-w-[calc(100vw-2rem)] rounded-3xl overflow-hidden shadow-2xl border border-th-accent-border bg-th-surface'
      }`}
    >
      {/* Top Header */}
      <div className="p-4 bg-th-elevated/80 border-b border-th-border flex items-center justify-between">
        <div className="flex items-center gap-3">
          <img
            src={remotePeer?.avatar || 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=400&q=80'}
            alt={remotePeer?.name || 'Call participant'}
            className="w-8 h-8 rounded-full object-cover border border-th-accent-border"
          />
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-heading font-semibold text-sm text-th-text">{remotePeer?.name || 'Peer'}</span>
              <ShieldCheck size={13} className="text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="text-[11px] text-th-accent-text font-mono">
              {callState === 'error'
                ? 'Call Unavailable'
                : callState === 'calling'
                  ? 'Calling / Ringing...'
                  : `Connected · ${formatDuration(callDuration)}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            aria-label={isExpanded ? 'Minimize call window' : 'Maximize call window'}
            className="p-1.5 text-th-text-secondary hover:text-th-text rounded-lg hover:bg-th-subtle transition-colors cursor-pointer"
            title={isExpanded ? 'Minimize' : 'Maximize'}
          >
            {isExpanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
        </div>
      </div>

      {/* Call Error Banner */}
      {errorMessage && (
        <div role="alert" className="px-4 py-3 bg-rose-50 dark:bg-rose-500/15 border-b border-rose-200 dark:border-rose-500/35 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle size={15} className="shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Permission Warning Notice if any */}
      {permissionNotice && (
        <div className="px-4 py-2 bg-amber-50 dark:bg-amber-500/15 border-b border-amber-200 dark:border-amber-500/35 text-amber-800 dark:text-amber-300 text-xs flex items-center gap-2">
          <AlertCircle size={14} className="shrink-0" />
          <span>{permissionNotice}</span>
        </div>
      )}

      {/* Video / Call Container */}
      <div className={`relative bg-th-canvas overflow-hidden flex items-center justify-center ${isExpanded ? 'flex-grow min-h-[450px]' : 'h-64'}`}>
        {callType === 'video' && remoteStream ? (
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="flex flex-col items-center justify-center p-6 text-center">
            <div className="relative mb-3">
              <img
                src={remotePeer?.avatar || 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=400&q=80'}
                alt={remotePeer?.name}
                className="w-20 h-20 rounded-full object-cover border-2 border-th-accent shadow-md animate-pulse-subtle"
              />
              <div
                className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full border-2 border-th-canvas ${
                  callState === 'error' ? 'bg-rose-500' : 'bg-emerald-500'
                }`}
              />
            </div>

            <p className="font-heading font-medium text-th-text text-base">
              {remotePeer?.name}
            </p>
            <p className="text-xs text-th-text-muted mt-0.5">
              {callState === 'error'
                ? 'Call connection failed'
                : callState === 'calling'
                  ? 'Establishing secure P2P connection...'
                  : 'Voice Stream Active · Encrypted WebRTC'}
            </p>

            {callState !== 'error' && (
              <div className="flex items-center gap-1 mt-4 h-6">
                {[40, 75, 55, 90, 65, 30, 85, 45, 95, 60].map((h, i) => (
                  <div
                    key={i}
                    style={{ height: `${h}%` }}
                    className="w-1 bg-th-accent rounded-full animate-pulse"
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Local Video Stream PIP */}
        {callType === 'video' && (
          <div className="absolute bottom-3 right-3 w-28 h-20 bg-th-surface rounded-xl overflow-hidden border border-th-accent-border shadow-lg">
            {isVideoEnabled && localStream ? (
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center text-[10px] text-th-text-muted bg-th-elevated">
                <VideoOff size={14} className="mb-0.5" />
                <span>Cam Off</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Calling Action Controls Footer */}
      <div className="p-4 bg-th-elevated/80 border-t border-th-border flex items-center justify-center gap-4">
        {callState !== 'error' && (
          <>
            <button
              type="button"
              onClick={toggleMute}
              aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
              title={isMuted ? 'Unmute microphone' : 'Mute microphone'}
              className={`p-3 rounded-full border transition-all cursor-pointer ${
                isMuted
                  ? 'bg-rose-500/15 border-rose-500 text-rose-600 dark:text-rose-400'
                  : 'bg-th-surface border-th-border text-th-text-secondary hover:bg-th-elevated'
              }`}
            >
              {isMuted ? <MicOff size={18} /> : <Mic size={18} />}
            </button>

            {callType === 'video' && (
              <button
                type="button"
                onClick={toggleVideo}
                aria-label={isVideoEnabled ? 'Turn camera off' : 'Turn camera on'}
                title={isVideoEnabled ? 'Turn camera off' : 'Turn camera on'}
                className={`p-3 rounded-full border transition-all cursor-pointer ${
                  !isVideoEnabled
                    ? 'bg-rose-500/15 border-rose-500 text-rose-600 dark:text-rose-400'
                    : 'bg-th-surface border-th-border text-th-text-secondary hover:bg-th-elevated'
                }`}
              >
                {isVideoEnabled ? <Video size={18} /> : <VideoOff size={18} />}
              </button>
            )}
          </>
        )}

        <button
          type="button"
          onClick={endCall}
          aria-label={callState === 'error' ? 'Dismiss call error' : 'End call'}
          title={callState === 'error' ? 'Close' : 'End Call'}
          className="p-3.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white transition-all transform hover:scale-105 shadow-md flex items-center gap-2 font-semibold text-xs px-5 cursor-pointer"
        >
          <PhoneOff size={18} />
          <span>{callState === 'error' ? 'Close' : 'End'}</span>
        </button>
      </div>
    </div>
  );
};
