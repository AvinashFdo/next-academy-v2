import { Request, Response, NextFunction } from 'express';
import * as userService from '../services/user.service';
import { sendPasswordResetEmailToUser } from '../services/auth.service';
import { UserRole, UserStatus } from '../generated/prisma';

export const getAllUsers = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { search, role, status, page, limit } = req.query;

    const result = await userService.getAllUsers({
      search: search as string,
      role: role as UserRole,
      status: status as UserStatus,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const getUserById = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const user = await userService.getUserById(String(req.params.id));
    res.status(200).json({ user });
  } catch (error) {
    next(error);
  }
};

export const createStaffUser = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { name, email, password, role, note } = req.body;

    if (!name || !email || !role) {
      res.status(400).json({ error: 'Name, email and role are required' });
      return;
    }

    const user = await userService.createStaffUser(
      {
        name,
        email,
        password,
        role,
        note: typeof note === 'string' ? note : undefined,
      },
      req.user!.id
    );

    res.status(201).json({
      message: 'User created successfully',
      user,
    });
  } catch (error) {
    next(error);
  }
};

export const updateUser = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const user = await userService.updateUser(
      String(req.params.id),
      req.body,
      req.user!.id
    );
    res.status(200).json({
      message: 'User updated successfully',
      user,
    });
  } catch (error) {
    next(error);
  }
};

export const changeUserRole = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { role } = req.body;

    if (!role) {
      res.status(400).json({ error: 'Role is required' });
      return;
    }

    const user = await userService.changeUserRole(
      String(req.params.id),
      role as UserRole,
      req.user!.id
    );

    res.status(200).json({
      message: 'User role updated successfully',
      user,
    });
  } catch (error) {
    next(error);
  }
};

// ─── Learner: my own profile ────────────────────────────────────────────────

export const updateMyProfile = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const profileImage = req.file ? `/uploads/thumbnails/${req.file.filename}` : undefined;
    const { name, removePhoto } = req.body;
    const user = await userService.updateMyProfile(req.user!.id, {
      ...(name && { name }),
      ...(profileImage
        ? { profileImage }
        : removePhoto === 'true'
          ? { profileImage: null }
          : {}),
    });
    res.status(200).json({ message: 'Profile updated successfully', user });
  } catch (error) {
    next(error);
  }
};

export const changeMyPassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      res.status(400).json({ error: 'Current and new password are required' });
      return;
    }
    await userService.changeMyPassword(req.user!.id, currentPassword, newPassword, req.get('user-agent'));
    res.status(200).json({ message: 'Password changed successfully' });
  } catch (error) {
    next(error);
  }
};

export const getMyNotificationPreferences = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const preferences = await userService.getMyNotificationPreferences(req.user!.id);
    res.status(200).json({ preferences });
  } catch (error) {
    next(error);
  }
};

export const updateMyNotificationPreferences = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const preferences = await userService.updateMyNotificationPreferences(req.user!.id, req.body);
    res.status(200).json({ preferences });
  } catch (error) {
    next(error);
  }
};

export const getMyTransactions = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const transactions = await userService.getMyTransactions(req.user!.id);
    res.status(200).json({ transactions });
  } catch (error) {
    next(error);
  }
};

export const changeUserStatus = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { status } = req.body;

    if (!status) {
      res.status(400).json({ error: 'Status is required' });
      return;
    }

    const user = await userService.changeUserStatus(
      String(req.params.id),
      status as UserStatus,
      req.user!.id
    );

    res.status(200).json({
      message: 'User status updated successfully',
      user,
    });
  } catch (error) {
    next(error);
  }
};

// Admin sends another user a password-reset link.
export const sendPasswordReset = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    await sendPasswordResetEmailToUser(String(req.params.id), req.user!.id);
    res.status(200).json({ message: 'Password reset email sent' });
  } catch (error) {
    next(error);
  }
};
