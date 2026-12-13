import { type NextFunction, type Request, type Response } from 'express';
import { type AdminService } from '../services/adminService';

export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  getOverview = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const overview = await this.adminService.getOverview();
      res.status(200).json(overview);
    } catch (error) {
      next(error);
    }
  };
}

