import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  FileText,
  MessageSquare,
  Network,
  Users,
  Calendar,
  Settings,
  Building,
  LogOut,
  Package,
  FileText as Quote,
  Lightbulb,
  HelpCircle,
  CheckCircle,
  TrendingUp,
  Sparkles,
  ImagePlus,
  ShieldCheck,
  Layers,
  HeartPulse,
  Globe,
  ClipboardCheck,
  Calculator,
  MailCheck,
  ChevronDown
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';

const sections = [
  {
    label: 'Overview',
    items: [
      { name: 'Dashboard', href: '/admin', icon: LayoutDashboard },
      { name: 'Points Checker', href: '/admin/points-checker', icon: ShieldCheck },
    ],
  },
  {
    label: 'Content',
    items: [
      { name: 'Clusters', href: '/admin/clusters', icon: Layers },
      { name: 'Blog Posts', href: '/admin/blog', icon: FileText },
      { name: 'Blog Audit', href: '/admin/blog/audit', icon: Sparkles },
      { name: 'QA Generator', href: '/admin/qa-generator', icon: MessageSquare },
      { name: 'FAQ Manager', href: '/admin/faq-manager', icon: HelpCircle },
      { name: 'Authors', href: '/admin/authors', icon: Users },
    ],
  },
  {
    label: 'SEO & Quality',
    items: [
      { name: 'Citation Health', href: '/admin/citation-health', icon: CheckCircle },
      { name: 'Image Alt Text', href: '/admin/image-alt-text', icon: ImagePlus },
      { name: 'Content Updates', href: '/admin/content-updates', icon: Calendar },
    ],
  },
  {
    label: 'Media',
    items: [
      { name: 'Image Health', href: '/admin/image-health', icon: HeartPulse },
      { name: 'Diagram Generator', href: '/admin/diagrams', icon: Network },
    ],
  },
  {
    label: 'AI & Tools',
    items: [
      { name: 'Master Prompt', href: '/admin/site-settings', icon: Lightbulb },
      { name: 'Referral Tracking', href: '/admin/referral-tracking', icon: TrendingUp },
    ],
  },
  {
    label: 'Client Engagements',
    items: [
      { name: 'AI Business Audit', href: '/admin/ai-audit', icon: ClipboardCheck },
      { name: 'Pricing Calculator', href: '/admin/pricing-calculator', icon: Calculator },
    ],
  },
  {
    label: 'Marketing',
    items: [
      { name: 'Social Planner', href: 'https://app.anamechimarketing.com/v2/location/rWOphmmpghPzvovqiqGW/marketing/social-planner', icon: MessageSquare, external: true },
    ],
  },
  {
    label: 'Settings',
    items: [
      { name: 'Site Settings', href: '/admin/site-settings', icon: Globe },
      { name: 'Service Packages', href: '/admin/packages', icon: Package },
      { name: 'Custom Quotes', href: '/admin/quotes', icon: Quote },
      { name: 'Pricing Settings', href: '/admin/pricing-settings', icon: Settings },
      { name: 'Business Settings', href: '/admin/business-settings', icon: Building },
    ],
  },
];

export function AdminSidebarContent({ isSuperAdmin, signOut }: { isSuperAdmin: boolean; signOut: () => void }) {
  const { pathname } = useLocation();

  return (
    <div className="flex h-full flex-col bg-card border-r border-border">
      <div className="flex h-16 items-center border-b border-border px-6">
        <img 
          src="/media/logo.png"
          alt="ANAMECHI Logo"
          className="h-9 w-9 mr-3"
        />
        <h2 className="text-xl font-bold text-foreground">ANAMECHI Admin</h2>
      </div>
      
      <nav aria-label="Admin navigation" className="flex-1 space-y-2 p-3 overflow-y-auto">
        {(isSuperAdmin ? [{ label: 'Super Admin', items: [{ name: 'Email Review', href: '/admin/email-review', icon: MailCheck }] }, ...sections] : sections).map(section => (
          <details key={section.label} className="admin-nav-group" open={section.items.some(item => item.href === pathname) || undefined}>
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-md px-3 py-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              {section.label}<ChevronDown className="admin-nav-chevron h-4 w-4 shrink-0" aria-hidden="true" />
            </summary>
            <div className="space-y-0.5 pb-2 pl-2">
              {section.items.map(item => (
                'external' in item && item.external ? (
                  <a key={item.name} href={item.href} target="_blank" rel="noreferrer" className="flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-md transition-colors text-muted-foreground hover:bg-secondary hover:text-foreground">
                    <item.icon className="h-4 w-4 shrink-0" />{item.name}
                  </a>
                ) : (
                  <NavLink key={item.name} to={item.href} end={item.href === '/admin'} className={({ isActive }) => `flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-md transition-colors ${isActive ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-secondary hover:text-foreground'}`}>
                    <item.icon className="h-4 w-4 shrink-0" />{item.name}
                  </NavLink>
                )
              ))}
            </div>
          </details>
        ))}
      </nav>

      <div className="border-t border-border p-4">
        <Button 
          onClick={() => signOut()}
          variant="ghost" 
          className="w-full justify-start"
        >
          <LogOut className="h-5 w-5 mr-3" />
          Sign Out
        </Button>
      </div>
    </div>
  );
}

export default function AdminSidebar() {
  const { signOut, isSuperAdmin } = useAuth();
  return <AdminSidebarContent isSuperAdmin={isSuperAdmin} signOut={signOut} />;
}
