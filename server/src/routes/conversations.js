import express from 'express';
import { models } from '../db.js';
import { authMiddleware, requireRole, STANDARD_USER_ROLES } from '../auth.js';
import { sendServerError } from '../utils/httpError.js';

const router = express.Router();

// Standard User accounts only; Delivery Partners cannot access peer messaging
router.use(authMiddleware, requireRole(STANDARD_USER_ROLES));

async function areUsersBlocked(userAId, userBId) {
  if (!userAId || !userBId) return false;
  const [userA, userB] = await Promise.all([
    models.User.findById(userAId),
    models.User.findById(userBId)
  ]);
  const aBlocked = Array.isArray(userA?.blockedUsers) && userA.blockedUsers.map(String).includes(String(userBId));
  const bBlocked = Array.isArray(userB?.blockedUsers) && userB.blockedUsers.map(String).includes(String(userAId));
  return aBlocked || bBlocked;
}

// List conversations for the authenticated user
router.get('/', authMiddleware, async (req, res) => {
  try {
    const userId = String(req.user._id);
    const conversations = await models.Conversation.find({});

    // Filter conversations where current user is a participant
    const userConvs = conversations.filter(c =>
      Array.isArray(c.participants) && c.participants.map(String).includes(userId)
    );

    userConvs.sort((a, b) => new Date(b.lastMessageAt || b.createdAt) - new Date(a.lastMessageAt || a.createdAt));

    res.json({ conversations: userConvs });
  } catch (err) {
    return sendServerError(res, 'conversations:list', err, 'Failed to fetch conversations.');
  }
});

// Start or get conversation with another user, optionally linked to an item
router.post('/', authMiddleware, async (req, res) => {
  try {
    const { recipientId, itemId } = req.body;
    const currentUserId = req.user._id;

    if (!recipientId) {
      return res.status(400).json({ error: 'Recipient ID is required.' });
    }

    if (String(recipientId) === String(currentUserId)) {
      return res.status(400).json({ error: 'Cannot start a conversation with yourself.' });
    }

    const recipient = await models.User.findById(recipientId);
    if (!recipient) {
      return res.status(404).json({ error: 'Recipient user not found.' });
    }

    if (await areUsersBlocked(currentUserId, recipientId)) {
      return res.status(403).json({ error: 'Cannot message this user because one account has blocked the other.' });
    }

    // Check if conversation already exists between these two
    const allConvs = await models.Conversation.find({});
    let existing = allConvs.find(c => {
      const p = c.participants || [];
      const hasBoth = p.includes(currentUserId) && p.includes(recipientId);
      if (itemId) {
        return hasBoth && c.itemContext && String(c.itemContext.id) === String(itemId);
      }
      return hasBoth;
    });

    if (existing) {
      return res.json({ conversation: existing });
    }

    // Get item context if supplied
    let itemContext = null;
    if (itemId) {
      const item = await models.Item.findById(itemId);
      if (item) {
        itemContext = {
          id: item._id,
          title: item.title,
          image: item.images && item.images.length > 0 ? item.images[0] : '',
          category: item.category
        };
      }
    }

    const newConv = await models.Conversation.create({
      participants: [currentUserId, recipientId],
      participantDetails: [
        { id: currentUserId, name: req.user.name, avatar: req.user.avatar },
        { id: recipient._id, name: recipient.name, avatar: recipient.avatar }
      ],
      itemContext,
      lastMessageText: 'Conversation started',
      lastMessageSender: currentUserId,
      lastMessageAt: new Date().toISOString(),
      unreadCount: {
        [recipientId]: 0,
        [currentUserId]: 0
      }
    });

    res.status(201).json({ conversation: newConv });
  } catch (err) {
    return sendServerError(res, 'conversations:create', err, 'Failed to create conversation.');
  }
});

// Get messages for a specific conversation
router.get('/:id/messages', authMiddleware, async (req, res) => {
  try {
    const conv = await models.Conversation.findById(req.params.id);
    if (!conv) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }

    // Authorization check: participant only
    if (!Array.isArray(conv.participants) || !conv.participants.map(String).includes(String(req.user._id))) {
      return res.status(403).json({ error: 'Access denied. You are not a participant in this conversation.' });
    }

    const messages = await models.Message.find({ conversationId: conv._id });
    messages.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

    // Clear unread count for current user
    const unreadCount = { ...(conv.unreadCount || {}) };
    unreadCount[req.user._id] = 0;
    await models.Conversation.findByIdAndUpdate(conv._id, { unreadCount });

    res.json({ conversation: conv, messages });
  } catch (err) {
    return sendServerError(res, 'conversations:messages:list', err, 'Failed to retrieve messages.');
  }
});

// Send message to conversation
router.post('/:id/messages', authMiddleware, async (req, res) => {
  try {
    const { text, imageUrl, messageType } = req.body;
    const conv = await models.Conversation.findById(req.params.id);

    if (!conv) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }

    if (!conv.participants.map(String).includes(String(req.user._id))) {
      return res.status(403).json({ error: 'Unauthorized to post messages here.' });
    }

    const recipientId = conv.participants.map(String).find(p => p !== String(req.user._id));
    if (recipientId && await areUsersBlocked(req.user._id, recipientId)) {
      return res.status(403).json({ error: 'Cannot send messages because one participant has blocked the other.' });
    }

    const trimmedText = typeof text === 'string' ? text.trim() : '';
    if (!trimmedText && !imageUrl) {
      return res.status(400).json({ error: 'Message cannot be empty.' });
    }

    const newMessage = await models.Message.create({
      conversationId: conv._id,
      sender: req.user._id,
      senderName: req.user.name,
      text: trimmedText,
      imageUrl: imageUrl || null,
      messageType: messageType || (imageUrl ? 'image' : 'text'),
      readBy: [req.user._id]
    });

    // Update conversation last message & increment unread for other participants
    const unreadCount = { ...(conv.unreadCount || {}) };
    if (recipientId) {
      unreadCount[recipientId] = (unreadCount[recipientId] || 0) + 1;
    }

    await models.Conversation.findByIdAndUpdate(conv._id, {
      lastMessageText: trimmedText || 'Sent an image attachment',
      lastMessageSender: req.user._id,
      lastMessageAt: new Date().toISOString(),
      unreadCount
    });

    const io = req.app.get('io');
    if (io) {
      io.to(`conv:${conv._id}`).emit('new_message', {
        message: newMessage,
        conversationId: conv._id
      });
      if (recipientId) {
        io.to(`user:${recipientId}`).emit('message_notification', {
          conversationId: conv._id,
          senderId: req.user._id,
          senderName: req.user.name,
          text: trimmedText || 'Sent an image',
          createdAt: newMessage.createdAt
        });
      }
    }

    res.status(201).json({ message: newMessage });
  } catch (err) {
    return sendServerError(res, 'conversations:messages:create', err, 'Failed to send message.');
  }
});

// Mark conversation read
router.post('/:id/read', authMiddleware, async (req, res) => {
  try {
    const conv = await models.Conversation.findById(req.params.id);
    if (!conv) return res.status(404).json({ error: 'Conversation not found' });

    if (!Array.isArray(conv.participants) || !conv.participants.map(String).includes(String(req.user._id))) {
      return res.status(403).json({ error: 'Access denied. You are not a participant in this conversation.' });
    }

    const unreadCount = { ...(conv.unreadCount || {}) };
    unreadCount[req.user._id] = 0;
    await models.Conversation.findByIdAndUpdate(conv._id, { unreadCount });

    res.json({ message: 'Marked as read' });
  } catch (err) {
    return sendServerError(res, 'conversations:read', err, 'Failed to update read status.');
  }
});

// Block or Report a conversation participant
router.post('/:id/report', authMiddleware, async (req, res) => {
  try {
    const { reason, description, blockUser } = req.body;
    const conv = await models.Conversation.findById(req.params.id);
    if (!conv) return res.status(404).json({ error: 'Conversation not found' });

    if (!Array.isArray(conv.participants) || !conv.participants.map(String).includes(String(req.user._id))) {
      return res.status(403).json({ error: 'Access denied. You are not a participant in this conversation.' });
    }

    const targetId = conv.participants.find(p => String(p) !== String(req.user._id));

    const report = await models.Report.create({
      reporter: req.user._id,
      targetType: 'user',
      targetId,
      conversationId: conv._id,
      reason: reason || 'Inappropriate communication',
      description: description || '',
      status: 'pending'
    });

    if (blockUser && targetId) {
      const blocked = req.user.blockedUsers || [];
      if (!blocked.includes(targetId)) {
        blocked.push(targetId);
        await models.User.findByIdAndUpdate(req.user._id, { blockedUsers: blocked });
      }
    }

    res.json({ message: 'Report submitted. Our community safety moderators have been alerted.', report });
  } catch (err) {
    return sendServerError(res, 'conversations:report', err, 'Failed to submit report.');
  }
});

export default router;
