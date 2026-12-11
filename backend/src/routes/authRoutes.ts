import { Router } from 'express';
import { AuthController } from '../controllers/authController';
import { type AuthService } from '../services/authService';

export function createAuthRouter(authService: AuthService): Router {
  const router = Router();
  const controller = new AuthController(authService);

  router.post('/register', controller.register);
  router.post('/login', controller.login);

  return router;
}
