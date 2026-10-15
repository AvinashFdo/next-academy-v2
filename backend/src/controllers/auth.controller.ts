import { Request, Response, NextFunction } from 'express';
import * as authService from '../services/auth.service';

export const register = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      res.status(400).json({ error: 'Name, email, and password are required' });
      return;
    }

    const result = await authService.registerUser({ name, email, password });
    res.status(201).json({
      message: 'Account created successfully',
      user: result.user,
      token: result.token,
    });
  } catch (error) {
    next(error);
  }
};

export const login = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required' });
      return;
    }

    const result = await authService.loginUser({ email, password });
    res.status(200).json({
      message: 'Logged in successfully',
      user: result.user,
      token: result.token,
    });
  } catch (error) {
    next(error);
  }
};

export const googleLogin = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { code } = req.body ?? {};

    if (typeof code !== 'string' || !code || code.length > 2048) {
      res.status(400).json({ error: 'Google authorisation code is required' });
      return;
    }

    const result = await authService.googleLogin(code, req.get('user-agent'));
    res.status(200).json({
      message: 'Logged in with Google successfully',
      user: result.user,
      token: result.token,
    });
  } catch (error) {
    next(error);
  }
};

export const forgotPassword = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { email } = req.body;

    if (!email) {
      res.status(400).json({ error: 'Email is required' });
      return;
    }

    await authService.forgotPassword(email);

    res.status(200).json({
      message: 'If an account exists with that email, a reset link has been sent.',
    });
  } catch (error) {
    next(error);
  }
};

export const resetPassword = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { token, password } = req.body;

    if (!token || !password) {
      res.status(400).json({ error: 'Token and password are required' });
      return;
    }

    await authService.resetPassword({ token, password, userAgent: req.get('user-agent') });
    res.status(200).json({ message: 'Password reset successfully' });
  } catch (error) {
    next(error);
  }
};

// The reset page calls this on load so a used or expired link shows the
// "expired" state instead of the form. Reveals nothing but valid / not valid.
export const validateResetToken = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    res.status(200).json({ valid: await authService.isResetTokenValid(token) });
  } catch (error) {
    next(error);
  }
};

export const getMe = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const user = await authService.getCurrentUser(req.user!.id);
    res.status(200).json({ user });
  } catch (error) {
    next(error);
  }
};
