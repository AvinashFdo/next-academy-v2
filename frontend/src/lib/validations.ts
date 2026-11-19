import { z } from 'zod';

// Validation schemas will be added here as features are built

export const emailSchema = z.string().email('Please enter a valid email address');

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[0-9]/, 'Password must contain at least one number');

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required'),
});

export const registerSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters'),
  email: emailSchema,
  password: passwordSchema,
  confirmPassword: z.string(),
}).refine((data) => data.password === data.confirmPassword, {
  message: 'Passwords do not match',
  path: ['confirmPassword'],
});

export type LoginFormData = z.infer<typeof loginSchema>;
export type RegisterFormData = z.infer<typeof registerSchema>;

// Prices are charged in USD (two decimal places). The server enforces the same rule for the
// configured currency; this gives the message next to the field.
const twoDecimals = (value: number) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
const PRICE_DECIMALS_MESSAGE = 'Enter an amount with no more than 2 decimal places.';

export const courseSchema = z.object({
  title: z.string().min(3, 'Title must be at least 3 characters'),
  shortDescription: z.string()
    .min(10, 'Short description must be at least 10 characters')
    .max(200, 'Short description must be under 200 characters'),
  description: z.string().min(20, 'Description must be at least 20 characters'),
  categoryId: z.string().min(1, 'Category is required'),
  subCategoryId: z.string().nullable().optional(),
  type: z.enum(['FREE', 'PAID']),
  level: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']),
  price: z.number().min(0, 'Price cannot be negative.').refine(twoDecimals, PRICE_DECIMALS_MESSAGE).optional(),
  compareAtPrice: z.number().min(0, 'Compare-at price cannot be negative.').refine(twoDecimals, PRICE_DECIMALS_MESSAGE).nullable().optional(),
  duration: z.string().min(1, 'Duration is required'),
  // null = instructor toggled off (hidden on the course page)
  instructorId: z.string().nullable().optional(),
  isFeatured: z.boolean().optional(),
  status: z.enum(['DRAFT', 'PUBLISHED', 'UNPUBLISHED', 'ARCHIVED']),
  learningOutcomes: z.array(z.string()).optional(),
  highlights: z.array(z.string()).optional(),
  whoIsItFor: z.array(z.string()).optional(),
  entryRequirements: z.array(z.string()).optional(),
  courseIncludes: z.array(z.string()).optional(),
  faqs: z.array(z.object({
    question: z.string().min(1, 'Question is required'),
    answer: z.string().min(1, 'Answer is required'),
  })).optional(),
});

export type CourseFormData = z.infer<typeof courseSchema>;
