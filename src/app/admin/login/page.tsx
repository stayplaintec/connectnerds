import { redirect } from 'next/navigation';
// The admin portal arrives in Phase 7. Admins use the same secure sign-in and queue until then.
export default function AdminLogin() { redirect('/staff/login'); }
