import { Request, Response, NextFunction } from 'express';
import * as quizService from '../services/quiz.service';

// Admin
export const getQuizByLesson = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const quiz = await quizService.getQuizByLesson(
      String(req.params.lessonId)
    );
    res.status(200).json({ quiz });
  } catch (error) {
    next(error);
  }
};

export const createQuiz = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { title, passMark, timeLimitMinutes } = req.body;

    if (!title) {
      res.status(400).json({ error: 'Quiz title is required' });
      return;
    }

    const quiz = await quizService.createQuiz(
      String(req.params.lessonId),
      { title, passMark, timeLimitMinutes }
    );

    res.status(201).json({
      message: 'Quiz created successfully',
      quiz,
    });
  } catch (error) {
    next(error);
  }
};

export const updateQuiz = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const quiz = await quizService.updateQuiz(
      String(req.params.quizId),
      req.body
    );
    res.status(200).json({
      message: 'Quiz updated successfully',
      quiz,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteQuiz = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    await quizService.deleteQuiz(String(req.params.quizId));
    res.status(200).json({ message: 'Quiz deleted successfully' });
  } catch (error) {
    next(error);
  }
};

export const addQuestion = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { text, type, expectedAnswer, options, config, topicLessonId } = req.body;

    if (!text || !type) {
      res.status(400).json({ error: 'Question text and type are required' });
      return;
    }

    const question = await quizService.addQuestion(
      String(req.params.quizId),
      { text, type, expectedAnswer, options, config, topicLessonId }
    );

    res.status(201).json({
      message: 'Question added successfully',
      question,
    });
  } catch (error) {
    next(error);
  }
};

export const updateQuestion = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const question = await quizService.updateQuestion(
      String(req.params.questionId),
      req.body
    );
    res.status(200).json({
      message: 'Question updated successfully',
      question,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteQuestion = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    await quizService.deleteQuestion(String(req.params.questionId));
    res.status(200).json({ message: 'Question deleted successfully' });
  } catch (error) {
    next(error);
  }
};

export const addOption = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { text, isCorrect } = req.body;

    if (!text) {
      res.status(400).json({ error: 'Option text is required' });
      return;
    }

    const option = await quizService.addOption(
      String(req.params.questionId),
      { text, isCorrect }
    );

    res.status(201).json({
      message: 'Option added successfully',
      option,
    });
  } catch (error) {
    next(error);
  }
};

export const updateOption = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const option = await quizService.updateOption(
      String(req.params.optionId),
      req.body
    );
    res.status(200).json({
      message: 'Option updated successfully',
      option,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteOption = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    await quizService.deleteOption(String(req.params.optionId));
    res.status(200).json({ message: 'Option deleted successfully' });
  } catch (error) {
    next(error);
  }
};

export const moveQuestion = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { direction } = req.body;

    if (!direction || !['up', 'down'].includes(direction)) {
      res.status(400).json({ error: 'Direction must be up or down' });
      return;
    }

    await quizService.moveQuestion(
      String(req.params.questionId),
      direction
    );

    res.status(200).json({ message: 'Question moved successfully' });
  } catch (error) {
    next(error);
  }
};

export const reorderQuestions = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    await quizService.reorderQuestions(String(req.params.quizId), req.body.questionIds);
    res.status(200).json({ message: 'Questions reordered successfully' });
  } catch (error) {
    next(error);
  }
};

// Learner
export const getQuizForLearner = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const quiz = await quizService.getQuizForLearner(
      String(req.params.lessonId),
      req.user!.id
    );
    res.status(200).json({ quiz });
  } catch (error) {
    next(error);
  }
};

export const startAttempt = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { courseId } = req.body;

    if (!courseId) {
      res.status(400).json({ error: 'courseId is required' });
      return;
    }

    const attempt = await quizService.startQuizAttempt(
      String(req.params.quizId),
      req.user!.id,
      courseId
    );

    res.status(201).json({
      message: 'Quiz started',
      attempt,
    });
  } catch (error) {
    next(error);
  }
};

export const submitAttempt = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { answers } = req.body;

    if (!Array.isArray(answers)) {
      res.status(400).json({ error: 'Answers must be an array' });
      return;
    }

    const attempt = await quizService.submitQuizAttempt(
      String(req.params.attemptId),
      req.user!.id,
      answers
    );

    res.status(200).json({
      message: 'Quiz submitted successfully',
      attempt,
    });
  } catch (error) {
    next(error);
  }
};

export const getLatestAttempt = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const attempt = await quizService.getLatestAttempt(
      String(req.params.quizId),
      req.user!.id
    );
    res.status(200).json({ attempt });
  } catch (error) {
    next(error);
  }
};

export const getMyAttempts = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const attempts = await quizService.getMyAttempts(
      req.user!.id,
      String(req.params.courseId)
    );
    res.status(200).json({ attempts });
  } catch (error) {
    next(error);
  }
};
