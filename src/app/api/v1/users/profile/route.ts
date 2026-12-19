import { ok } from '@/lib/api/envelope';
import { readJson } from '@/lib/api/body';
import { route } from '@/lib/api/handler';
import { getOwnProfile, updateOwnProfile } from '@/lib/services/profiles';
import { profileUpdateInput } from '@/lib/validators/user';

export const dynamic = 'force-dynamic';
export const GET = route('authenticated', async ({ principal }) => ok(await getOwnProfile(principal)));
export const PATCH = route('authenticated', async ({ req, principal }) =>
  ok(await updateOwnProfile(principal, await readJson(req, profileUpdateInput))));
