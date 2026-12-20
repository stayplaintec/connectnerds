export const dynamic = 'force-dynamic';
export const metadata = { robots: { index: false, follow: false } };
export default function StaffLayout({ children }: { children: React.ReactNode }) { return <div className="min-h-screen bg-muted/40">{children}</div>; }
