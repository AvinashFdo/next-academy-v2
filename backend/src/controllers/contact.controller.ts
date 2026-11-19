import { Request, Response, NextFunction } from 'express';
import * as contactService from '../services/contact.service';
import { verifyToken } from '../utils/jwt';

// POST /api/contact. Public. A signed-in visitor's id is attached when the token is valid;
// a missing or bad token is simply ignored (the form works for everyone).
export const submitContact = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    let userId: string | null = null;
    const header = req.headers.authorization;
    if (header?.startsWith('Bearer ')) {
      try {
        userId = verifyToken(header.split(' ')[1]).id;
      } catch {
        // anonymous
      }
    }
    const { reference } = await contactService.submitContact(req.body ?? {}, userId);
    res.status(201).json({ reference });
  } catch (error) {
    next(error);
  }
};
