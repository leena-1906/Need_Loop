import express from 'express';
import { models } from '../db.js';
import { authMiddleware, requireRole, STANDARD_USER_ROLES } from '../auth.js';
import { sendServerError } from '../utils/httpError.js';

const router = express.Router();

// Standard User accounts only; protect ICE credentials and call history/logging
router.use(authMiddleware, requireRole(STANDARD_USER_ROLES));

// Safe ICE Servers (STUN & optional TURN) configuration
router.get('/ice-servers', (req, res) => {
  const iceServers = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' }
  ];

  // If environment variables specify TURN credentials, securely inject them
  if (process.env.TURN_URL) {
    iceServers.push({
      urls: process.env.TURN_URL,
      username: process.env.TURN_USERNAME || '',
      credential: process.env.TURN_CREDENTIAL || ''
    });
  }

  res.json({
    iceServers,
    turnConfigured: Boolean(process.env.TURN_URL),
    stunCount: 3,
    note: 'Using standard STUN servers. To configure enterprise TURN for symmetric NATs, set TURN_URL in server .env.'
  });
});

// Record completed or missed call log
router.post('/log', authMiddleware, async (req, res) => {
  try {
    const { recipientId, callType, status, durationSeconds, startedAt, endedAt } = req.body;

    const log = await models.CallLog.create({
      caller: req.user._id,
      callerName: req.user.name,
      recipient: recipientId,
      callType: callType || 'video',
      status: status || 'completed', // completed, missed, rejected, failed
      durationSeconds: Number(durationSeconds) || 0,
      startedAt: startedAt || new Date().toISOString(),
      endedAt: endedAt || new Date().toISOString()
    });

    res.status(201).json({ callLog: log });
  } catch (err) {
    return sendServerError(res, 'calls:log', err, 'Failed to record call log.');
  }
});

// Get user call history
router.get('/history', authMiddleware, async (req, res) => {
  try {
    const logs = await models.CallLog.find({
      $or: [{ caller: req.user._id }, { recipient: req.user._id }]
    });
    logs.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    res.json({ callLogs: logs.slice(0, 30) });
  } catch (err) {
    return sendServerError(res, 'calls:history', err, 'Failed to fetch call history.');
  }
});

export default router;
