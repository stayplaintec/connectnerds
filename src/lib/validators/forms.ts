// Lightweight client-side schemas (no OpenAPI runtime in the browser bundle). The server schemas remain the authority.
import { z } from 'zod';
import { isAfrican } from '@/lib/countries';

export const registerForm = z.object({
  account_type: z.enum(['employer', 'freelancer']),
  full_name: z.string().trim().min(2, 'Enter your full name.').max(120),
  email: z.string().email('Enter a valid email address.'),
  password: z.string().min(10, 'Use at least 10 characters.').max(128),
  country_code: z.string().length(2, 'Choose your country.')
}).superRefine((v, ctx) => {
  if (v.account_type === 'freelancer' && v.country_code.length === 2 && !isAfrican(v.country_code))
    ctx.addIssue({ code: 'custom', path: ['country_code'], message: 'Freelancers must be based in an African country.' });
});
export const loginForm = z.object({ email: z.string().email('Enter a valid email address.'), password: z.string().min(1, 'Enter your password.') });
