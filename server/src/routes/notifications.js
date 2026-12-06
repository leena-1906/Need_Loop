import express from 'express';
import { models } from '../db.js';
import { authMiddleware } from '../auth.js';
import { sendServerError } from '../utils/httpError.js';

const router = express.Router();

router.get('/', authMiddleware, async (req, res) => {
  try {
    const notifications = await models.Notification.find({ recipient: req.user._id });
    notifications.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    const unreadCount = notifications.filter(n => !n.read).length;
    res.json({ notifications, unreadCount });
  } catch (err) {
    return sendServerError(res, 'notifications:list', err, 'Failed to fetch notifications.');
  }
});

router.patch('/:id/read', authMiddleware, async (req, res) => {
  try {
    const existing = await models.Notification.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Notification not found.' });
    }

    if (String(existing.recipient) !== String(req.user._id)) {
      return res.status(403).json({ error: 'Access denied. You can only modify your own notifications.' });
    }

    const updated = await models.Notification.findByIdAndUpdate(existing._id, { read: true });
    const io = req.app.get('io');
    if (io) {
      const userNotifs = await models.Notification.find({ recipient: req.user._id });
      const unreadCount = userNotifs.filter(n => !n.read).length;
      io.to(`user:${String(req.user._id)}`).emit('notifications_updated', { unreadCount });
    }
    res.json({ notification: updated });
  } catch (err) {
    return sendServerError(res, 'notifications:read', err, 'Failed to update notification.');
  }
});

router.post('/mark-all-read', authMiddleware, async (req, res) => {
  try {
    const userNotifs = await models.Notification.find({ recipient: req.user._id });
    for (const notif of userNotifs) {
      if (!notif.read) {
        await models.Notification.findByIdAndUpdate(notif._id, { read: true });
      }
    }
    const io = req.app.get('io');
    if (io) {
      io.to(`user:${String(req.user._id)}`).emit('notifications_updated', { unreadCount: 0 });
    }
    res.json({ message: 'All notifications marked as read' });
  } catch (err) {
    return sendServerError(res, 'notifications:mark-all-read', err, 'Failed to mark notifications as read.');
  }
});

export default router;
