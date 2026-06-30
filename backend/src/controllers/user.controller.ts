import { Request, Response, NextFunction } from 'express';
import * as userService from '../services/user.service';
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
    const { name, email, password, role } = req.body;

    if (!name || !email || !password || !role) {
      res.status(400).json({
        error: 'Name, email, password, and role are required',
      });
      return;
    }

    const user = await userService.createStaffUser({
      name,
      email,
      password,
      role,
    });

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
      req.body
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
      role as UserRole
    );

    res.status(200).json({
      message: 'User role updated successfully',
      user,
    });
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
      status as UserStatus
    );

    res.status(200).json({
      message: 'User status updated successfully',
      user,
    });
  } catch (error) {
    next(error);
  }
};
