import { models } from './db.js';
import { verifyToken, resolveAuthenticatedAccount, isStandardUserRole } from './auth.js';
import { getPublicErrorMessage } from './utils/httpError.js';

// In-memory mapping of active connected users: userId -> Set of socketIds
const onlineUsers = new Map();
// Active calls mapping: callSessionId -> callState
const activeCalls = new Map();

async function isPairBlocked(userAId, userBId) {
  const [userA, userB] = await Promise.all([
    models.User.findById(userAId),
    models.User.findById(userBId)
  ]);
  const aBlocked = Array.isArray(userA?.blockedUsers) && userA.blockedUsers.map(String).includes(String(userBId));
  const bBlocked = Array.isArray(userB?.blockedUsers) && userB.blockedUsers.map(String).includes(String(userAId));
  return aBlocked || bBlocked;
}

function extractSocketToken(socket) {
  const authToken = socket.handshake.auth?.token;
  if (typeof authToken === 'string' && authToken.trim()) {
    return authToken.startsWith('Bearer ') ? authToken.slice(7).trim() : authToken.trim();
  }
  const authHeader = socket.handshake.headers?.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

function findAuthorizedCall(userId, callSessionId, peerId) {
  if (callSessionId && activeCalls.has(callSessionId)) {
    const call = activeCalls.get(callSessionId);
    if (String(call.callerId) === userId || String(call.recipientId) === userId) {
      return call;
    }
    return null;
  }
  if (peerId) {
    const target = String(peerId);
    for (const call of activeCalls.values()) {
      const isPair =
        (String(call.callerId) === userId && String(call.recipientId) === target) ||
        (String(call.recipientId) === userId && String(call.callerId) === target);
      if (isPair) return call;
    }
  }
  return null;
}

export function setupSocketIO(io) {
  // Authenticate every Socket.IO connection via JWT
  io.use(async (socket, next) => {
    try {
      const token = extractSocketToken(socket);
      if (!token) {
        return next(new Error('Authentication required. No token provided.'));
      }

      const decoded = verifyToken(token);
      const account = await resolveAuthenticatedAccount(decoded);
      if (!account) {
        return next(new Error('Authentication failed. Account not found.'));
      }

      socket.user = {
        _id: String(account._id),
        name: account.name,
        avatar: account.avatar || '',
        role: account.role || 'customer'
      };
      return next();
    } catch (err) {
      return next(new Error('Invalid or expired authentication token.'));
    }
  });

  io.on('connection', (socket) => {
    const authenticatedUserId = socket.user._id;
    socket.join(`user:${authenticatedUserId}`);

    if (!onlineUsers.has(authenticatedUserId)) {
      onlineUsers.set(authenticatedUserId, new Set());
    }
    onlineUsers.get(authenticatedUserId).add(socket.id);

    io.emit('user_presence_update', {
      userId: authenticatedUserId,
      status: 'online',
      onlineUserIds: Array.from(onlineUsers.keys())
    });

    // Backward-compatible presence event: ignore any client-supplied userId
    socket.on('register_user', () => {
      socket.join(`user:${authenticatedUserId}`);
      io.emit('user_presence_update', {
        userId: authenticatedUserId,
        status: 'online',
        onlineUserIds: Array.from(onlineUsers.keys())
      });
    });

    // Join conversation room only if standard user & participant
    socket.on('join_conversation', async (conversationId, ack) => {
      try {
        if (!isStandardUserRole(socket.user?.role)) {
          const error = 'Messaging requires a standard member account.';
          socket.emit('socket_error', { error });
          if (typeof ack === 'function') ack({ ok: false, error });
          return;
        }
        if (!conversationId) {
          if (typeof ack === 'function') ack({ ok: false, error: 'Conversation ID is required.' });
          return;
        }
        const conv = await models.Conversation.findById(conversationId);
        if (!conv || !Array.isArray(conv.participants)) {
          const error = 'Conversation not found.';
          socket.emit('socket_error', { error });
          if (typeof ack === 'function') ack({ ok: false, error });
          return;
        }
        const isParticipant = conv.participants.map(String).includes(authenticatedUserId);
        if (!isParticipant) {
          const error = 'Access denied to this conversation.';
          socket.emit('socket_error', { error });
          if (typeof ack === 'function') ack({ ok: false, error });
          return;
        }
        socket.join(`conv:${conversationId}`);
        if (typeof ack === 'function') ack({ ok: true, conversationId });
      } catch (err) {
        console.error('Socket join_conversation error:', err.message);
        if (typeof ack === 'function') {
          ack({ ok: false, error: getPublicErrorMessage('Unable to join conversation.', err) });
        }
      }
    });

    // Leave conversation room
    socket.on('leave_conversation', (conversationId) => {
      if (conversationId) {
        socket.leave(`conv:${conversationId}`);
      }
    });

    // Typing indicators (identity derived strictly from socket.user)
    socket.on('typing_start', async ({ conversationId }) => {
      try {
        if (!isStandardUserRole(socket.user?.role) || !conversationId) return;
        const conv = await models.Conversation.findById(conversationId);
        if (!conv || !Array.isArray(conv.participants)) return;
        if (!conv.participants.map(String).includes(authenticatedUserId)) return;

        socket.to(`conv:${conversationId}`).emit('user_typing', {
          conversationId,
          userId: authenticatedUserId,
          userName: socket.user.name,
          isTyping: true
        });
      } catch (err) {
        console.error('Socket typing_start error:', err.message);
      }
    });

    socket.on('typing_stop', async ({ conversationId }) => {
      try {
        if (!isStandardUserRole(socket.user?.role) || !conversationId) return;
        const conv = await models.Conversation.findById(conversationId);
        if (!conv || !Array.isArray(conv.participants)) return;
        if (!conv.participants.map(String).includes(authenticatedUserId)) return;

        socket.to(`conv:${conversationId}`).emit('user_typing', {
          conversationId,
          userId: authenticatedUserId,
          isTyping: false
        });
      } catch (err) {
        console.error('Socket typing_stop error:', err.message);
      }
    });

    // Real-time message dispatch & broadcast (sender derived strictly from verified token)
    socket.on('send_message', async (data, ack) => {
      try {
        if (!isStandardUserRole(socket.user?.role)) {
          const error = 'Messaging requires a standard member account.';
          socket.emit('socket_error', { error });
          if (typeof ack === 'function') ack({ ok: false, error });
          return;
        }
        const { conversationId, text, imageUrl, messageType, clientTempId } = data || {};
        if (!conversationId) {
          if (typeof ack === 'function') ack({ ok: false, error: 'Conversation ID is required.' });
          return;
        }

        const trimmedText = typeof text === 'string' ? text.trim() : '';
        if (!trimmedText && !imageUrl) {
          const error = 'Message cannot be empty.';
          socket.emit('socket_error', { error });
          if (typeof ack === 'function') ack({ ok: false, error });
          return;
        }

        const conv = await models.Conversation.findById(conversationId);
        if (!conv || !Array.isArray(conv.participants)) {
          const error = 'Conversation not found.';
          socket.emit('socket_error', { error });
          if (typeof ack === 'function') ack({ ok: false, error });
          return;
        }

        const participants = conv.participants.map(String);
        if (!participants.includes(authenticatedUserId)) {
          const error = 'You are not a participant in this conversation.';
          socket.emit('socket_error', { error });
          if (typeof ack === 'function') ack({ ok: false, error });
          return;
        }

        const senderId = authenticatedUserId;
        const senderName = socket.user.name;
        const recipientId = participants.find(p => p !== senderId);

        if (recipientId && await isPairBlocked(senderId, recipientId)) {
          const error = 'Messaging is unavailable because one user blocked the other.';
          socket.emit('socket_error', { error });
          if (typeof ack === 'function') ack({ ok: false, error });
          return;
        }

        // Ensure authorized sender is joined to room even if send_message raced ahead of join_conversation
        socket.join(`conv:${conv._id}`);

        const newMessage = await models.Message.create({
          conversationId: conv._id,
          sender: senderId,
          senderName,
          text: trimmedText,
          imageUrl: imageUrl || null,
          messageType: messageType || (imageUrl ? 'image' : 'text'),
          readBy: [senderId]
        });

        const unreadCount = { ...(conv.unreadCount || {}) };
        if (recipientId) {
          unreadCount[recipientId] = (unreadCount[recipientId] || 0) + 1;
        }

        await models.Conversation.findByIdAndUpdate(conv._id, {
          lastMessageText: trimmedText || 'Sent an image attachment',
          lastMessageSender: senderId,
          lastMessageAt: new Date().toISOString(),
          unreadCount
        });

        io.to(`conv:${conv._id}`).emit('new_message', {
          message: newMessage,
          conversationId: conv._id,
          ...(clientTempId ? { clientTempId } : {})
        });

        if (recipientId) {
          io.to(`user:${recipientId}`).emit('message_notification', {
            conversationId: conv._id,
            senderId,
            senderName,
            text: trimmedText || 'Sent an image',
            createdAt: newMessage.createdAt
          });
        }

        if (typeof ack === 'function') {
          ack({ ok: true, message: newMessage, ...(clientTempId ? { clientTempId } : {}) });
        }
      } catch (err) {
        console.error('Socket send_message error:', err.message);
        if (typeof ack === 'function') {
          ack({ ok: false, error: getPublicErrorMessage('Unable to send message.', err) });
        }
      }
    });

    // ==========================================
    // Authenticated WebRTC Signalling
    // ==========================================

    // 1. Initiate Call
    socket.on('call_initiate', async ({ recipientId, callType, conversationId, callSessionId: clientCallSessionId }) => {
      try {
        if (!isStandardUserRole(socket.user?.role)) {
          socket.emit('socket_error', { error: 'Voice/video calling requires a standard member account.' });
          return;
        }
        if (!recipientId || String(recipientId) === authenticatedUserId) return;
        const targetId = String(recipientId);

        if (conversationId) {
          const conv = await models.Conversation.findById(conversationId);
          if (!conv || !Array.isArray(conv.participants)) return;
          const participants = conv.participants.map(String);
          if (!participants.includes(authenticatedUserId) || !participants.includes(targetId)) {
            return;
          }
        } else {
          const recipient = await models.User.findById(targetId);
          if (!recipient) return;
        }

        if (await isPairBlocked(authenticatedUserId, targetId)) {
          socket.emit('socket_error', { error: 'Calls are unavailable because one user blocked the other.' });
          return;
        }

        const safeClientSessionId =
          typeof clientCallSessionId === 'string' &&
          clientCallSessionId.startsWith(`call_${authenticatedUserId}_`) &&
          !activeCalls.has(clientCallSessionId)
            ? clientCallSessionId
            : null;
        const callSessionId = safeClientSessionId || `call_${authenticatedUserId}_${targetId}_${Date.now()}`;
        activeCalls.set(callSessionId, {
          callSessionId,
          callerId: authenticatedUserId,
          callerName: socket.user.name,
          callerAvatar: socket.user.avatar,
          recipientId: targetId,
          callType: callType || 'video',
          conversationId: conversationId || '',
          startedAt: new Date().toISOString(),
          status: 'ringing'
        });

        socket.emit('call_initiated', {
          callSessionId,
          recipientId: targetId
        });

        io.to(`user:${targetId}`).emit('incoming_call', {
          callSessionId,
          callerId: authenticatedUserId,
          callerName: socket.user.name,
          callerAvatar: socket.user.avatar,
          callType: callType || 'video',
          conversationId: conversationId || ''
        });
      } catch (err) {
        console.error('Socket call_initiate error:', err.message);
      }
    });

    // 2. Accept Call (only intended recipient)
    socket.on('call_accept', ({ callSessionId }) => {
      const callState = activeCalls.get(callSessionId);
      if (!callState || String(callState.recipientId) !== authenticatedUserId) return;

      callState.status = 'connected';
      callState.connectedAt = new Date().toISOString();

      io.to(`user:${callState.callerId}`).emit('call_accepted', {
        callSessionId,
        connectedAt: callState.connectedAt
      });
    });

    // 3. Reject Call (only intended recipient)
    socket.on('call_reject', async ({ callSessionId, reason }) => {
      const callState = activeCalls.get(callSessionId);
      if (!callState || String(callState.recipientId) !== authenticatedUserId) return;

      callState.status = 'rejected';
      await models.CallLog.create({
        caller: callState.callerId,
        recipient: callState.recipientId,
        callType: callState.callType,
        status: 'rejected',
        durationSeconds: 0,
        startedAt: callState.startedAt,
        endedAt: new Date().toISOString()
      });
      activeCalls.delete(callSessionId);

      io.to(`user:${callState.callerId}`).emit('call_rejected', {
        callSessionId,
        reason: reason || 'User declined the call.'
      });
    });

    // 4. WebRTC SDP Offer Relay
    socket.on('webrtc_offer', ({ targetUserId, offer, callSessionId }) => {
      const callState = findAuthorizedCall(authenticatedUserId, callSessionId, targetUserId);
      if (!callState) return;
      const peerId = String(callState.callerId) === authenticatedUserId ? callState.recipientId : callState.callerId;

      io.to(`user:${peerId}`).emit('webrtc_offer', {
        offer,
        senderUserId: authenticatedUserId,
        callSessionId: callState.callSessionId
      });
    });

    // 5. WebRTC SDP Answer Relay
    socket.on('webrtc_answer', ({ targetUserId, answer, callSessionId }) => {
      const callState = findAuthorizedCall(authenticatedUserId, callSessionId, targetUserId);
      if (!callState) return;
      const peerId = String(callState.callerId) === authenticatedUserId ? callState.recipientId : callState.callerId;

      io.to(`user:${peerId}`).emit('webrtc_answer', {
        answer,
        senderUserId: authenticatedUserId,
        callSessionId: callState.callSessionId
      });
    });

    // 6. ICE Candidate Relay
    socket.on('ice_candidate', ({ targetUserId, candidate, callSessionId }) => {
      const callState = findAuthorizedCall(authenticatedUserId, callSessionId, targetUserId);
      if (!callState) return;
      const peerId = String(callState.callerId) === authenticatedUserId ? callState.recipientId : callState.callerId;

      io.to(`user:${peerId}`).emit('ice_candidate', {
        candidate,
        senderUserId: authenticatedUserId,
        callSessionId: callState.callSessionId
      });
    });

    // 7. End Call
    socket.on('call_end', async ({ callSessionId, targetUserId, durationSeconds }) => {
      const callState = findAuthorizedCall(authenticatedUserId, callSessionId, targetUserId);
      if (!callState) return;

      const peerId = String(callState.callerId) === authenticatedUserId ? callState.recipientId : callState.callerId;
      await models.CallLog.create({
        caller: callState.callerId,
        recipient: callState.recipientId,
        callType: callState.callType,
        status: durationSeconds > 0 ? 'completed' : 'missed',
        durationSeconds: Number(durationSeconds) || 0,
        startedAt: callState.startedAt,
        endedAt: new Date().toISOString()
      });
      activeCalls.delete(callState.callSessionId);

      io.to(`user:${peerId}`).emit('call_ended', {
        callSessionId: callState.callSessionId,
        durationSeconds: durationSeconds || 0
      });
    });

    // Disconnect cleanup
    socket.on('disconnect', async () => {
      if (onlineUsers.has(authenticatedUserId)) {
        const userSockets = onlineUsers.get(authenticatedUserId);
        userSockets.delete(socket.id);
        if (userSockets.size === 0) {
          onlineUsers.delete(authenticatedUserId);
          io.emit('user_presence_update', {
            userId: authenticatedUserId,
            status: 'offline',
            onlineUserIds: Array.from(onlineUsers.keys())
          });

          // Clean up any active calls owned by the disconnected user
          for (const [sessionId, callState] of activeCalls.entries()) {
            if (
              String(callState.callerId) === authenticatedUserId ||
              String(callState.recipientId) === authenticatedUserId
            ) {
              const peerId =
                String(callState.callerId) === authenticatedUserId
                  ? callState.recipientId
                  : callState.callerId;
              const endedAt = new Date().toISOString();
              const connectedMs = callState.connectedAt ? new Date(callState.connectedAt).getTime() : NaN;
              const durationSeconds = Number.isFinite(connectedMs)
                ? Math.max(0, Math.round((Date.now() - connectedMs) / 1000))
                : 0;
              try {
                await models.CallLog.create({
                  caller: callState.callerId,
                  recipient: callState.recipientId,
                  callType: callState.callType,
                  status: callState.status === 'connected' ? 'completed' : 'missed',
                  durationSeconds,
                  startedAt: callState.startedAt,
                  endedAt
                });
              } catch {}
              activeCalls.delete(sessionId);
              io.to(`user:${peerId}`).emit('call_ended', {
                callSessionId: sessionId,
                durationSeconds,
                reason: 'Peer disconnected.'
              });
            }
          }
        }
      }
    });
  });
}
