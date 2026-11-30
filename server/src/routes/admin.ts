
import { Router } from 'express';
import { requireAdmin } from '../auth/session.js';

const router = Router();

// Protect every administrative endpoint.
router.use(requireAdmin);

// GET /api/admin/status
router.get('/status', (req, res) => {
  res.status(200).json({
    message: 'Administrator access granted',
    user: req.user,
  });
});

export default router;