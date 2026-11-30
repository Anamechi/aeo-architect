import { useEffect, useState } from 'react';
import { Outlet, Link, useLocation } from 'react-router-dom';
import AdminSidebar from './AdminSidebar';
import { Button } from '@/components/ui/button';
import { ExternalLink, Menu, X } from 'lucide-react';
import './admin-theme.css';

export default function AdminLayout() {
  const [navigationOpen, setNavigationOpen] = useState(false);
  const location = useLocation();
  useEffect(() => {
    document.body.classList.add('anamechi-admin-theme');
    return () => document.body.classList.remove('anamechi-admin-theme');
  }, []);
  useEffect(() => setNavigationOpen(false), [location.pathname]);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setNavigationOpen(false); };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, []);
  return <div className="anamechi-admin flex h-screen w-full overflow-hidden bg-background">
    {navigationOpen && <button aria-label="Close navigation" className="fixed inset-0 z-30 bg-black/40 md:hidden" onClick={() => setNavigationOpen(false)}/>}
    <aside id="admin-navigation" className={`${navigationOpen ? 'flex' : 'hidden'} admin-sidebar fixed inset-y-0 left-0 z-40 w-64 flex-shrink-0 md:static md:flex`}><AdminSidebar/></aside>
    <main className="min-w-0 flex-1 flex flex-col overflow-hidden">
      <header className="admin-header min-h-16 border-b border-border flex items-center justify-between gap-3 px-4 md:px-8 bg-card">
        <div className="flex items-center gap-3"><Button size="icon" variant="ghost" className="md:hidden" aria-controls="admin-navigation" aria-expanded={navigationOpen} aria-label={navigationOpen ? 'Close navigation' : 'Open navigation'} onClick={() => setNavigationOpen(!navigationOpen)}>{navigationOpen ? <X className="h-5 w-5"/> : <Menu className="h-5 w-5"/>}</Button><p className="text-base font-semibold text-foreground">Admin workspace</p></div>
        <Link to="/" target="_blank" rel="noopener noreferrer"><Button variant="outline" size="sm"><ExternalLink className="mr-2 h-4 w-4"/>View Site</Button></Link>
      </header>
      <div className="admin-brand-bar" aria-hidden="true"/>
      <div className="flex-1 overflow-y-auto p-4 md:p-8"><div className="mx-auto max-w-[1500px]"><Outlet/></div></div>
    </main>
  </div>;
}
