import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { useSocket } from './SocketContext';
import { useAuth } from './AuthContext';
import { api } from '../services/api';

export type CallType = 'audio' | 'video';
export type CallState = 'idle' | 'calling' | 'incoming' | 'connected' | 'ended' | 'error';

interface PeerProfile {
  id: string;
  name: string;
  avatar: string;
}

interface CallContextType {
  callState: CallState;
  callType: CallType;
  callSessionId: string | null;
  remotePeer: PeerProfile | null;
  incomingCaller: PeerProfile | null;
  isMuted: boolean;
  isVideoEnabled: boolean;
  callDuration: number;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  errorMessage: string | null;
  permissionNotice: string | null;
  initiateCall: (recipient: PeerProfile, type: CallType, conversationId?: string) => Promise<void>;
  acceptCall: () => Promise<void>;
  rejectCall: (reason?: string) => void;
  endCall: () => void;
  toggleMute: () => void;
  toggleVideo: () => void;
}

const CallContext = createContext<CallContextType | undefined>(undefined);

export const CallProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { socket } = useSocket();
  const { user } = useAuth();

  const [callState, setCallState] = useState<CallState>('idle');
  const [callType, setCallType] = useState<CallType>('video');
  const [callSessionId, setCallSessionId] = useState<string | null>(null);
  const [remotePeer, setRemotePeer] = useState<PeerProfile | null>(null);
  const [incomingCaller, setIncomingCaller] = useState<PeerProfile | null>(null);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isVideoEnabled, setIsVideoEnabled] = useState<boolean>(true);
  const [callDuration, setCallDuration] = useState<number>(0);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [permissionNotice, setPermissionNotice] = useState<string | null>(null);

  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const durationTimerRef = useRef<any>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const callSessionIdRef = useRef<string | null>(null);
  const remotePeerRef = useRef<PeerProfile | null>(null);
  const audioFallbackRef = useRef<{ ctx: AudioContext; osc: OscillatorNode } | null>(null);

  // Setup duration timer
  useEffect(() => {
    if (callState === 'connected') {
      durationTimerRef.current = setInterval(() => {
        setCallDuration(d => d + 1);
      }, 1000);
    } else {
      if (durationTimerRef.current) clearInterval(durationTimerRef.current);
      if (callState === 'idle') setCallDuration(0);
    }
    return () => {
      if (durationTimerRef.current) clearInterval(durationTimerRef.current);
    };
  }, [callState]);

  // Cleanup helper
  const cleanupCall = (nextState: CallState = 'idle', preserveError = false) => {
    if (audioFallbackRef.current) {
      try { audioFallbackRef.current.osc.stop(); } catch {}
      try { audioFallbackRef.current.ctx.close(); } catch {}
      audioFallbackRef.current = null;
    }

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach(track => {
        try { track.stop(); } catch {}
      });
      localStreamRef.current = null;
    }
    setLocalStream(null);

    if (peerConnectionRef.current) {
      try {
        peerConnectionRef.current.onicecandidate = null;
        peerConnectionRef.current.ontrack = null;
        peerConnectionRef.current.close();
      } catch {}
      peerConnectionRef.current = null;
    }

    callSessionIdRef.current = null;
    remotePeerRef.current = null;
    setRemoteStream(null);
    setCallState(nextState);
    setIncomingCaller(null);
    if (!preserveError) {
      setErrorMessage(null);
      setRemotePeer(null);
    }
    setCallSessionId(null);
    setIsMuted(false);
    setIsVideoEnabled(true);
    setPermissionNotice(null);
  };

  // Socket event listeners for WebRTC Signalling
  useEffect(() => {
    if (!socket) return;

    // 1. Outgoing call ack from server with canonical callSessionId
    socket.on('call_initiated', (data: { callSessionId: string }) => {
      if (data?.callSessionId) {
        callSessionIdRef.current = data.callSessionId;
        setCallSessionId(data.callSessionId);
      }
    });

    // 2. Incoming Call received
    socket.on('incoming_call', (data: {
      callSessionId: string;
      callerId: string;
      callerName: string;
      callerAvatar: string;
      callType: CallType;
      conversationId: string;
    }) => {
      if (localStreamRef.current || peerConnectionRef.current) {
        cleanupCall('incoming');
      }
      callSessionIdRef.current = data.callSessionId;
      setCallSessionId(data.callSessionId);
      setCallType(data.callType);
      setErrorMessage(null);
      setIncomingCaller({
        id: data.callerId,
        name: data.callerName,
        avatar: data.callerAvatar
      });
      setCallState('incoming');
    });

    // 3. Call Accepted by recipient
    socket.on('call_accepted', async (data: { callSessionId?: string }) => {
      const activeSessionId = data?.callSessionId || callSessionIdRef.current;
      if (activeSessionId) {
        callSessionIdRef.current = activeSessionId;
        setCallSessionId(activeSessionId);
      }
      setCallState('connected');
      const targetPeer = remotePeerRef.current;
      if (peerConnectionRef.current && targetPeer) {
        try {
          const offer = await peerConnectionRef.current.createOffer();
          await peerConnectionRef.current.setLocalDescription(offer);
          socket.emit('webrtc_offer', {
            targetUserId: targetPeer.id,
            offer,
            callSessionId: activeSessionId
          });
        } catch (e: any) {
          setErrorMessage('Failed to establish WebRTC offer: ' + (e?.message || 'Unknown error'));
          cleanupCall('error', true);
        }
      }
    });

    // 4. Call Rejected
    socket.on('call_rejected', (data: { reason?: string }) => {
      setErrorMessage(data?.reason || 'The user was unavailable or declined the call.');
      cleanupCall('error', true);
    });

    // 5. WebRTC Offer received (recipient receives caller offer)
    socket.on('webrtc_offer', async (data: { offer: RTCSessionDescriptionInit; senderUserId: string; callSessionId: string }) => {
      if (!peerConnectionRef.current) return;
      try {
        if (data.callSessionId) {
          callSessionIdRef.current = data.callSessionId;
          setCallSessionId(data.callSessionId);
        }
        await peerConnectionRef.current.setRemoteDescription(new RTCSessionDescription(data.offer));
        const answer = await peerConnectionRef.current.createAnswer();
        await peerConnectionRef.current.setLocalDescription(answer);
        socket.emit('webrtc_answer', {
          targetUserId: data.senderUserId,
          answer,
          callSessionId: data.callSessionId
        });
      } catch (e: any) {
        setErrorMessage('Failed to answer WebRTC call: ' + (e?.message || 'Unknown error'));
        cleanupCall('error', true);
      }
    });

    // 6. WebRTC Answer received (caller receives recipient answer)
    socket.on('webrtc_answer', async (data: { answer: RTCSessionDescriptionInit }) => {
      if (!peerConnectionRef.current) return;
      try {
        await peerConnectionRef.current.setRemoteDescription(new RTCSessionDescription(data.answer));
      } catch (e: any) {
        setErrorMessage('Failed to complete call handshake: ' + (e?.message || 'Unknown error'));
      }
    });

    // 7. ICE Candidate received
    socket.on('ice_candidate', async (data: { candidate: RTCIceCandidateInit }) => {
      if (!peerConnectionRef.current) return;
      try {
        await peerConnectionRef.current.addIceCandidate(new RTCIceCandidate(data.candidate));
      } catch (e: any) {
        console.error('Error adding ICE candidate:', e);
      }
    });

    // 8. Call Ended by peer
    socket.on('call_ended', (data?: { reason?: string }) => {
      if (data?.reason) {
        setErrorMessage(data.reason);
        cleanupCall('error', true);
      } else {
        cleanupCall('idle');
      }
    });

    return () => {
      socket.off('call_initiated');
      socket.off('incoming_call');
      socket.off('call_accepted');
      socket.off('call_rejected');
      socket.off('webrtc_offer');
      socket.off('webrtc_answer');
      socket.off('ice_candidate');
      socket.off('call_ended');
    };
  }, [socket]);

  // Initialize MediaStream and RTCPeerConnection
  const setupMediaAndPeer = async (targetPeerId: string, type: CallType, sessionId: string): Promise<boolean> => {
    try {
      setPermissionNotice(null);
      setErrorMessage(null);

      // Fetch safe ICE servers configuration from backend
      const { iceServers } = await api.get<{ iceServers: RTCIceServer[] }>('/calls/ice-servers').catch(() => ({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
      }));

      const pc = new RTCPeerConnection({ iceServers });
      peerConnectionRef.current = pc;

      // Handle remote tracks
      pc.ontrack = (event) => {
        if (event.streams && event.streams[0]) {
          setRemoteStream(event.streams[0]);
        }
      };

      // Handle ICE candidates using live sessionId ref (never stale null closure)
      pc.onicecandidate = (event) => {
        if (event.candidate && socket) {
          socket.emit('ice_candidate', {
            targetUserId: targetPeerId,
            candidate: event.candidate,
            callSessionId: callSessionIdRef.current || sessionId
          });
        }
      };

      // Acquire User Media
      let stream: MediaStream | null = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: type === 'video' ? { width: { ideal: 1280 }, height: { ideal: 720 } } : false
        });
      } catch (mediaErr: any) {
        console.warn('getUserMedia permission denied or not available:', mediaErr);
        setPermissionNotice(
          'Camera/Microphone access was denied or unavailable on this device. Fallback media signalling is active.'
        );
        try {
          const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
          const ctx = new AudioCtx();
          const osc = ctx.createOscillator();
          const dst = ctx.createMediaStreamDestination();
          osc.connect(dst);
          osc.start();
          audioFallbackRef.current = { ctx, osc };
          stream = dst.stream;
        } catch {
          stream = new MediaStream();
        }
      }

      if (stream) {
        localStreamRef.current = stream;
        setLocalStream(stream);
        stream.getTracks().forEach(track => {
          pc.addTrack(track, stream!);
        });
      }

      return true;
    } catch (err: any) {
      setErrorMessage('Failed to configure WebRTC call: ' + (err?.message || 'Hardware or browser error'));
      return false;
    }
  };

  // Initiate outgoing call
  const initiateCall = async (recipient: PeerProfile, type: CallType, conversationId?: string) => {
    if (!user) return;
    if (!socket || !socket.connected) {
      setRemotePeer(recipient);
      remotePeerRef.current = recipient;
      setCallType(type);
      setErrorMessage('Real-time call server is disconnected. Check your connection and try again.');
      setCallState('error');
      return;
    }

    const sessionId = `call_${user._id}_${recipient.id}_${Date.now()}`;
    callSessionIdRef.current = sessionId;
    remotePeerRef.current = recipient;
    setCallSessionId(sessionId);
    setCallType(type);
    setRemotePeer(recipient);
    setErrorMessage(null);
    setCallState('calling');

    const ok = await setupMediaAndPeer(recipient.id, type, sessionId);
    if (!ok) {
      cleanupCall('error', true);
      return;
    }

    socket.emit('call_initiate', {
      callSessionId: sessionId,
      recipientId: recipient.id,
      callerId: user._id,
      callerName: user.name,
      callerAvatar: user.avatar,
      callType: type,
      conversationId: conversationId || ''
    });
  };

  // Accept incoming call
  const acceptCall = async () => {
    const activeSessionId = callSessionIdRef.current || callSessionId;
    if (!socket || !incomingCaller || !activeSessionId) return;

    remotePeerRef.current = incomingCaller;
    setRemotePeer(incomingCaller);
    setCallState('connected');

    const ok = await setupMediaAndPeer(incomingCaller.id, callType, activeSessionId);
    if (!ok) {
      socket.emit('call_reject', {
        callSessionId: activeSessionId,
        callerId: incomingCaller.id,
        reason: 'Hardware setup error on peer device'
      });
      cleanupCall('error', true);
      return;
    }

    socket.emit('call_accept', {
      callSessionId: activeSessionId,
      callerId: incomingCaller.id
    });
  };

  // Reject incoming call
  const rejectCall = (reason: string = 'Declined by user') => {
    const activeSessionId = callSessionIdRef.current || callSessionId;
    if (socket && incomingCaller && activeSessionId) {
      socket.emit('call_reject', {
        callSessionId: activeSessionId,
        callerId: incomingCaller.id,
        reason
      });
    }
    cleanupCall('idle');
  };

  // End active call (or dismiss error modal)
  const endCall = () => {
    const activeSessionId = callSessionIdRef.current || callSessionId;
    const activePeer = remotePeerRef.current || remotePeer;
    if (activePeer && activeSessionId && callState !== 'error') {
      if (socket && socket.connected) {
        // Server socket 'call_end' handler writes CallLog; avoid duplicate API write
        socket.emit('call_end', {
          callSessionId: activeSessionId,
          targetUserId: activePeer.id,
          durationSeconds: callDuration
        });
      } else {
        api.post('/calls/log', {
          recipientId: activePeer.id,
          callType,
          status: callDuration > 0 ? 'completed' : 'missed',
          durationSeconds: callDuration
        }).catch(() => {});
      }
    }
    cleanupCall('idle');
  };

  // Toggle Mute
  const toggleMute = () => {
    if (localStreamRef.current) {
      const audioTracks = localStreamRef.current.getAudioTracks();
      if (audioTracks.length > 0) {
        const nextEnabled = !audioTracks[0].enabled;
        audioTracks[0].enabled = nextEnabled;
        setIsMuted(!nextEnabled);
      }
    }
  };

  // Toggle Video
  const toggleVideo = () => {
    if (localStreamRef.current) {
      const videoTracks = localStreamRef.current.getVideoTracks();
      if (videoTracks.length > 0) {
        const nextEnabled = !videoTracks[0].enabled;
        videoTracks[0].enabled = nextEnabled;
        setIsVideoEnabled(nextEnabled);
      }
    }
  };

  return (
    <CallContext.Provider
      value={{
        callState,
        callType,
        callSessionId,
        remotePeer,
        incomingCaller,
        isMuted,
        isVideoEnabled,
        callDuration,
        localStream,
        remoteStream,
        errorMessage,
        permissionNotice,
        initiateCall,
        acceptCall,
        rejectCall,
        endCall,
        toggleMute,
        toggleVideo
      }}
    >
      {children}
    </CallContext.Provider>
  );
};

export const useCall = () => {
  const context = useContext(CallContext);
  if (!context) {
    throw new Error('useCall must be used within a CallProvider');
  }
  return context;
};
