import { Request, Response, NextFunction } from 'express';
import * as assessmentService from '../services/assessment.service';

// ─── Admin ────────────────────────────────────────────────────────────────────

export const createAssessment = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const quiz = await assessmentService.createAssessment(String(req.params.moduleId));
    res.status(201).json({ message: 'Assessment created successfully', quiz });
  } catch (error) {
    next(error);
  }
};

export const getAssessmentByModule = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const data = await assessmentService.getAssessmentByModule(String(req.params.moduleId));
    res.status(200).json(data);
  } catch (error) {
    next(error);
  }
};

export const updateAssessment = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { title, passMark, timeLimitMinutes } = req.body;
    const quiz = await assessmentService.updateAssessment(String(req.params.id), {
      title,
      passMark: passMark !== undefined ? Number(passMark) : undefined,
      timeLimitMinutes: timeLimitMinutes === null ? null : timeLimitMinutes !== undefined ? Number(timeLimitMinutes) : undefined,
    });
    res.status(200).json({ message: 'Assessment updated successfully', quiz });
  } catch (error) {
    next(error);
  }
};

export const deleteAssessment = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    await assessmentService.deleteAssessment(String(req.params.id));
    res.status(200).json({ message: 'Assessment deleted successfully' });
  } catch (error) {
    next(error);
  }
};

// ─── Learner ──────────────────────────────────────────────────────────────────

export const getAssessmentIntro = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const data = await assessmentService.getAssessmentIntro(String(req.params.id), req.user!.id);
    res.status(200).json(data);
  } catch (error) {
    next(error);
  }
};

export const startAttempt = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const data = await assessmentService.startAssessmentAttempt(String(req.params.id), req.user!.id);
    res.status(201).json(data);
  } catch (error) {
    next(error);
  }
};

export const saveAnswer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { questionId, optionId } = req.body;
    if (!questionId) {
      res.status(400).json({ error: 'questionId is required' });
      return;
    }
    await assessmentService.saveAssessmentAnswer(
      String(req.params.attemptId),
      req.user!.id,
      String(questionId),
      optionId ? String(optionId) : null
    );
    res.status(200).json({ message: 'Answer saved' });
  } catch (error) {
    next(error);
  }
};

export const submitAttempt = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const result = await assessmentService.submitAssessmentAttempt(String(req.params.attemptId), req.user!.id);
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};
