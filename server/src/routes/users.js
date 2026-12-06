import express from 'express';
import { models } from '../db.js';
import { sendServerError } from '../utils/httpError.js';

const router = express.Router();

// Public non-sensitive member profile (for ItemCard & /users/:id profile pages)
router.get('/:id', async (req, res) => {
  try {
    const user = await models.User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ error: 'User profile not found.' });
    }

    const emailVerified = Boolean(user.emailVerified);
    const phoneVerified = Boolean(user.phoneVerified);

    return res.json({
      user: {
        _id: user._id,
        name: user.name,
        avatar: user.avatar,
        bio: user.bio,
        neighbourhood: user.neighbourhood,
        trustScore: user.trustScore,
        isVerifiedDemo: Boolean(user.isVerifiedDemo || (emailVerified && phoneVerified)),
        verificationType: user.verificationType || null,
        emailVerified,
        phoneVerified,
        completedLoopsCount: user.completedLoopsCount || 0,
        itemsSharedCount: user.itemsSharedCount || 0,
        rating: user.rating ?? null,
        createdAt: user.createdAt
      }
    });
  } catch (err) {
    return sendServerError(res, 'users:profile', err, 'Failed to load user profile.');
  }
});

export default router;
