import { z } from 'zod';

/**
 * Public self-registration strictly assigns the 'developer' role.
 * Elevated roles ('reviewer', 'admin') must only be granted through a trusted
 * administrative path or seed script (never self-assigned on signup).
 */
export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().trim().toLowerCase().email('Please provide a valid email address'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password cannot exceed 128 characters'),
  role: z
    .enum(['developer'], {
      errorMap: () => ({
        message:
          'Public self-registration only permits the developer role. Elevated roles must be assigned by an administrator.',
      }),
    })
    .optional()
    .default('developer'),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please provide a valid email address'),
  password: z.string().min(1, 'Password is required'),
});
