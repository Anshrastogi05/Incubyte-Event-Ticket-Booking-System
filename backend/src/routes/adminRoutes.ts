import { Router } from 'express';
import { AdminController } from '../controllers/adminController';
import { authenticate, requireRole } from '../middleware/authMiddleware';
import { type AdminService } from '../services/adminService';

export function createAdminRouter(adminService: AdminService): Router {
  const router = Router();
  const controller = new AdminController(adminService);

  router.use(authenticate, requireRole('ADMIN'));
  router.get('/overview', controller.getOverview);

  return router;
}

