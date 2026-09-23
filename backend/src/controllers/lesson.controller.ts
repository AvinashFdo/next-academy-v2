import { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import * as lessonService from '../services/lesson.service';
import prisma from '../utils/prisma';

export const getLessons = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const lessons = await lessonService.getLessonsByCourse(
      String(req.params.courseId)
    );
    res.status(200).json({ lessons });
  } catch (error) {
    next(error);
  }
};

export const getLesson = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const lesson = await lessonService.getLessonById(
      String(req.params.lessonId)
    );
    res.status(200).json({ lesson });
  } catch (error) {
    next(error);
  }
};

export const addLesson = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { title, description, videoUrl, embedCode } = req.body;

    if (!title) {
      res.status(400).json({ error: 'Lesson title is required' });
      return;
    }

    const lesson = await lessonService.addLesson(
      String(req.params.courseId),
      { title, description, videoUrl, embedCode }
    );

    res.status(201).json({ message: 'Lesson added successfully', lesson });
  } catch (error) {
    next(error);
  }
};

export const editLesson = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const lesson = await lessonService.editLesson(
      String(req.params.lessonId),
      req.body
    );
    res.status(200).json({ message: 'Lesson updated successfully', lesson });
  } catch (error) {
    next(error);
  }
};

export const deleteLesson = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    await lessonService.deleteLesson(String(req.params.lessonId));
    res.status(200).json({ message: 'Lesson deleted successfully' });
  } catch (error) {
    next(error);
  }
};

export const reorderLessons = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { lessonOrders } = req.body;

    if (!Array.isArray(lessonOrders)) {
      res.status(400).json({ error: 'lessonOrders must be an array' });
      return;
    }

    const lessons = await lessonService.reorderLessons(
      String(req.params.courseId),
      lessonOrders
    );

    res.status(200).json({ lessons });
  } catch (error) {
    next(error);
  }
};

export const uploadInteractive = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'HTML file is required' });
      return;
    }

    const lesson = await lessonService.uploadInteractive(
      String(req.params.lessonId),
      req.file
    );

    res.status(200).json({
      message: 'Interactive content uploaded successfully',
      lesson,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteInteractive = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const lesson = await lessonService.deleteInteractive(
      String(req.params.lessonId)
    );
    res.status(200).json({
      message: 'Interactive content deleted successfully',
      lesson,
    });
  } catch (error) {
    next(error);
  }
};

// This route deliberately skips the `authenticate` middleware: it is loaded
// as an <iframe src>, which cannot send an Authorization header, so the
// token is accepted as a query param and verified manually below.
export const serveInteractive = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    // Accept token from Authorization header OR query param
    const token = req.headers.authorization?.split(' ')[1] ||
      (req.query.token as string);

    if (!token) {
      res.status(401).json({ error: 'No token provided' });
      return;
    }

    let authedUser: { id: string; email: string; role: string };
    try {
      const { verifyToken } = await import('../utils/jwt');
      const decoded = verifyToken(token);
      const user = await prisma.user.findUnique({
        where: { id: decoded.id },
        select: { id: true, email: true, role: true, status: true },
      });
      if (!user || user.status !== 'ACTIVE') {
        res.status(403).json({ error: 'Account inactive' });
        return;
      }
      authedUser = { id: user.id, email: user.email, role: user.role };
    } catch {
      res.status(401).json({ error: 'Invalid token' });
      return;
    }

    const lesson = await prisma.lesson.findUnique({
      where: { id: String(req.params.lessonId) },
      select: {
        interactiveUrl: true,
        courseId: true,
      },
    });

    if (!lesson?.interactiveUrl) {
      res.status(404).json({ error: 'No interactive content found' });
      return;
    }

    // Admins can always access
    if (authedUser.role !== 'ADMIN') {
      // Learners must be enrolled
      const enrollment = await prisma.enrollment.findUnique({
        where: {
          userId_courseId: {
            userId: authedUser.id,
            courseId: lesson.courseId,
          },
        },
      });

      if (!enrollment) {
        res.status(403).json({
          error: 'You must be enrolled to access this content',
        });
        return;
      }
    }

    const filePath = path.join(
      __dirname,
      '../../',
      lesson.interactiveUrl.replace(/^\//, '')
    );

    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'File not found' });
      return;
    }

    // Modify helmet's existing CSP in place instead of overwriting it, so
    // object-src/default-src/etc. stay in effect for this response. Two
    // directives need adjusting for this route specifically:
    //  - frame-ancestors: helmet defaults to 'self', which would block the
    //    frontend (a different origin in dev) from framing this response.
    //  - script-src: Lumi/H5P self-contained exports embed their JS as
    //    inline <script> tags by design (that's the whole point of the
    //    "self-contained HTML, no relative paths" format) — helmet's
    //    default `script-src 'self'` has no 'unsafe-inline', so those
    //    inline scripts get silently blocked and the content never
    //    initializes. This is scoped to only this route, not applied
    //    globally to the rest of the API.
    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
    const existingCsp = res.getHeader('Content-Security-Policy');
    const cspValue = Array.isArray(existingCsp)
      ? existingCsp.join('; ')
      : String(existingCsp ?? '');
    const directives = cspValue
      .split(';')
      .map((d) => d.trim())
      .filter((d) => d && !d.startsWith('frame-ancestors') && !d.startsWith('script-src'));
    directives.push(`frame-ancestors 'self' ${frontendUrl}`);
    directives.push("script-src 'self' 'unsafe-inline'");
    res.setHeader('Content-Security-Policy', directives.join('; '));

    // Cross-origin framing also requires dropping X-Frame-Options, which
    // CSP frame-ancestors supersedes in every modern browser. Note: we do
    // NOT set X-Frame-Options: ALLOW-FROM here — that directive was removed
    // from every current browser years ago, and an unrecognized XFO value
    // causes some browsers (e.g. Chrome) to deny framing outright, which
    // would break this iframe rather than permit it.
    res.removeHeader('X-Frame-Options');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Content-Type', 'text/html');
    res.sendFile(filePath);
  } catch (error) {
    next(error);
  }
};
