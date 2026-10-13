export type UserRole = 'LEARNER' | 'ADMIN' | 'FINANCE';
export type UserStatus = 'ACTIVE' | 'INACTIVE';
export type AuthProvider = 'LOCAL' | 'GOOGLE';
export type CourseStatus = 'DRAFT' | 'PUBLISHED' | 'UNPUBLISHED' | 'ARCHIVED';
export type CourseType = 'FREE' | 'PAID';
export type CourseLevel = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
export type PaymentStatus = 'FREE' | 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED' | 'COMPLIMENTARY';
export type TransactionStatus = 'PENDING' | 'COMPLETED' | 'FAILED' | 'REFUNDED';
export type QuestionType = 'MCQ' | 'SHORT_ANSWER';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  profileImage?: string;
  createdAt: string;
}

export interface Course {
  id: string;
  title: string;
  slug: string;
  description: string;
  shortDescription: string;
  category: string;
  type: CourseType;
  level: CourseLevel;
  price: number;
  duration: string;
  instructor: string;
  thumbnail?: string;
  status: CourseStatus;
  learningOutcomes: string[];
  highlights: string[];
  whoIsItFor: string[];
  entryRequirements: string[];
  courseIncludes: string[];
  faqs: { question: string; answer: string }[];
  createdAt: string;
  lessons?: Lesson[];
  _count?: { enrollments: number };
}

export interface Lesson {
  id: string;
  courseId: string;
  title: string;
  description?: string;
  videoUrl?: string;
  embedCode?: string;
  interactiveUrl?: string;
  keyTakeaways: string[];
  order: number;
  resources?: LessonResource[];
  quiz?: Quiz;
}

export interface LessonResource {
  id: string;
  lessonId: string;
  name: string;
  fileUrl: string;
  fileType: string;
  fileSize: number;
}

export interface Quiz {
  id: string;
  lessonId: string;
  title: string;
  passMark: number;
  timeLimitMinutes?: number;
  questions?: Question[];
}

export interface Question {
  id: string;
  quizId: string;
  text: string;
  type: QuestionType;
  order: number;
  options?: Option[];
  expectedAnswer?: string;
}

export interface Option {
  id: string;
  questionId: string;
  text: string;
  order: number;
}

export interface Enrollment {
  id: string;
  userId: string;
  courseId: string;
  paymentStatus: PaymentStatus;
  progress: number;
  enrolledAt: string;
  course?: Course;
  user?: User;
}

export interface QuizAttempt {
  id: string;
  userId: string;
  quizId: string;
  courseId: string;
  score: number;
  passed: boolean;
  startedAt: string;
  submittedAt: string;
}

export interface Certificate {
  id: string;
  userId: string;
  courseId: string;
  issuedAt: string;
  certificateNumber: string;
  fileUrl?: string;
  course?: Course;
}

export interface Transaction {
  id: string;
  userId: string;
  courseId: string;
  stripePaymentIntentId: string;
  amount: number;
  currency: string;
  status: TransactionStatus;
  createdAt: string;
  user?: User;
  course?: Course;
}

export interface ApiResponse<T> {
  data?: T;
  message?: string;
  error?: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
