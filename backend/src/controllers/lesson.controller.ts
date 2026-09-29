import { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import * as lessonService from '../services/lesson.service';
import prisma from '../utils/prisma';
import { safeResolvePath, UPLOAD_DIRS } from '../utils/files';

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
    const { title, description, videoUrl, embedCode, moduleId, durationMinutes } = req.body;

    if (!title) {
      res.status(400).json({ error: 'Lesson title is required' });
      return;
    }

    const lesson = await lessonService.addLesson(
      String(req.params.courseId),
      {
        title, description, videoUrl, embedCode, moduleId,
        durationMinutes: durationMinutes !== undefined ? Number(durationMinutes) : undefined,
      }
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
    // Explicitly whitelist allowed fields - never pass req.body
    // directly to prevent interactiveUrl/courseId injection
    const allowedFields: {
      title?: string;
      description?: string;
      videoUrl?: string;
      embedCode?: string;
      moduleId?: string;
      durationMinutes?: number;
      keyTakeaways?: string[];
    } = {};

    if (req.body.title !== undefined) {
      allowedFields.title = String(req.body.title);
    }
    if (req.body.description !== undefined) {
      allowedFields.description = String(req.body.description);
    }
    if (req.body.videoUrl !== undefined) {
      allowedFields.videoUrl = String(req.body.videoUrl);
    }
    if (req.body.embedCode !== undefined) {
      allowedFields.embedCode = String(req.body.embedCode);
    }
    if (req.body.moduleId !== undefined) {
      allowedFields.moduleId = String(req.body.moduleId);
    }
    if (req.body.durationMinutes !== undefined) {
      allowedFields.durationMinutes = Number(req.body.durationMinutes);
    }
    if (req.body.keyTakeaways !== undefined) {
      allowedFields.keyTakeaways = Array.isArray(req.body.keyTakeaways)
        ? req.body.keyTakeaways.map((t: unknown) => String(t))
        : [];
    }

    const lesson = await lessonService.editLesson(
      String(req.params.lessonId),
      allowedFields
    );
    res.status(200).json({
      message: 'Lesson updated successfully',
      lesson,
    });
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

// Mints a short-lived, single-use serve token for the interactive/serve
// endpoint below. Enrollment (or ADMIN bypass) is verified here, once,
// at mint time — the serve endpoint itself no longer needs the learner's
// real JWT, so there is nothing long-lived to steal from its URL.
export const generateInteractiveToken = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const lessonId = String(req.params.lessonId);
    const userId = req.user!.id;

    // Verify the lesson exists and has interactive content
    const lesson = await prisma.lesson.findUnique({
      where: { id: lessonId },
      select: { interactiveUrl: true, courseId: true },
    });

    if (!lesson?.interactiveUrl) {
      res.status(404).json({
        error: 'No interactive content for this lesson',
      });
      return;
    }

    // Verify enrollment (admin bypass)
    if (req.user!.role !== 'ADMIN') {
      const enrollment = await prisma.enrollment.findUnique({
        where: {
          userId_courseId: {
            userId,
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

    const { generateServeToken } = await import('../utils/jwt');
    const serveToken = generateServeToken(userId, lessonId);

    res.status(200).json({ token: serveToken });
  } catch (error) {
    next(error);
  }
};

// This route deliberately skips the `authenticate` middleware: it is loaded
// as an <iframe src>, which cannot send an Authorization header. It only
// accepts the short-lived, single-use serve token minted by
// generateInteractiveToken above — never the learner's real session JWT —
// so there is no long-lived credential exposed via this URL's query string.
export const serveInteractive = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const serveToken = req.query.token as string;

    if (!serveToken) {
      res.status(401).send('<h1>Unauthorized</h1>');
      return;
    }

    const { consumeServeToken } = await import('../utils/jwt');
    const tokenData = consumeServeToken(serveToken);

    if (!tokenData) {
      res.status(401).send('<h1>Invalid or expired token</h1>');
      return;
    }

    // Verify the token's lessonId matches the requested lessonId
    if (tokenData.lessonId !== String(req.params.lessonId)) {
      res.status(403).send('<h1>Forbidden</h1>');
      return;
    }

    // Fetch lesson and serve file - enrollment already verified
    // at token generation time
    const lesson = await prisma.lesson.findUnique({
      where: { id: String(req.params.lessonId) },
      select: { interactiveUrl: true },
    });

    if (!lesson?.interactiveUrl) {
      res.status(404).send('<h1>Not found</h1>');
      return;
    }

    const filePath = safeResolvePath(
      lesson.interactiveUrl,
      UPLOAD_DIRS.interactive
    );

    if (!fs.existsSync(filePath)) {
      res.status(404).send('<h1>File not found</h1>');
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
    // Preserved from the Round 1 F2 fix: modify helmet's existing CSP in
    // place (frame-ancestors, script-src) instead of overwriting the whole
    // header, so default-src/object-src/style-src etc. stay in effect.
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
