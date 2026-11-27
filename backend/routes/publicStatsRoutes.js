import express from 'express';
import rateLimit from 'express-rate-limit';
import { getPublicStats } from '../controllers/publicStatsController.js';

const router = express.Router();

const statsLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
});

router.get('/', statsLimiter, getPublicStats);

export default router;
