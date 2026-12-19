import { ok } from '@/lib/api/envelope';
import { ApiError } from '@/lib/api/errors';
import { route } from '@/lib/api/handler';
import { setAvatar } from '@/lib/services/profiles';

export const dynamic = 'force-dynamic';

export const POST = route('authenticated', async ({ req, principal }) => {
  let form: FormData;
  try { form = await req.formData(); } catch { throw new ApiError('validation_error', 'Send the image as multipart form data.'); }
  const file = form.get('file');
  if (!(file instanceof File)) throw new ApiError('validation_error', 'Attach the image in a "file" field.');
  return ok(await setAvatar(principal, file));
});
