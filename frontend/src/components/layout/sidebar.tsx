import { useState } from 'react'
import {
  ArrowLeftRight,
  Bus,
  Briefcase,
  BookOpen,
  Building2,
  CalendarClock,
  CalendarOff,
  ChevronDown,
  ClipboardList,
  FolderKanban,
  ListChecks,
  Contact,
  FileText,
  Globe,
  Handshake,
  Landmark,
  LandPlot,
  LayoutDashboard,
  Map,
  PieChart,
  Receipt,
  Scale,
  ShieldCheck,
  UserCog,
  UserSquare2,
  Users,
  Wallet,
  Warehouse,
} from 'lucide-react'
import { AnimatePresence, motion } from 'framer-motion'
import { NavLink, useLocation } from 'react-router-dom'

import { cn } from '@/lib/utils'

interface NavItem {
  label: string
  icon: typeof LayoutDashboard
  path?: string
  /** Match the path exactly, so a parent route isn't highlighted on its children. */
  end?: boolean
}

interface NavGroup {
  label: string
  icon: typeof LayoutDashboard
  items: NavItem[]
}

type NavEntry = NavItem | NavGroup

function isGroup(entry: NavEntry): entry is NavGroup {
  return 'items' in entry
}

const navEntries: NavEntry[] = [
  { label: 'Dashboard', icon: LayoutDashboard, path: '/dashboard' },
  {
    label: 'Tasks',
    icon: ListChecks,
    items: [
      { label: 'My Tasks', icon: ListChecks, path: '/tasks', end: true },
      { label: 'Boards', icon: FolderKanban, path: '/tasks/boards' },
    ],
  },
  {
    label: 'Land & Projects',
    icon: Building2,
    items: [
      { label: 'Land Acquisition', icon: Handshake, path: '/acquisitions' },
      { label: 'Projects', icon: Building2, path: '/projects' },
      { label: 'Plots', icon: LandPlot, path: '/plots' },
      { label: 'Inventory', icon: Warehouse, path: '/inventory' },
      { label: 'Survey', icon: Map, path: '/surveys' },
      { label: 'GIS Map', icon: Globe, path: '/gis' },
    ],
  },
  {
    label: 'Sales & CRM',
    icon: Receipt,
    items: [
      { label: 'Site Visits', icon: Bus, path: '/site-visits' },
      { label: 'Reservations', icon: CalendarClock, path: '/reservations' },
      { label: 'Leads', icon: Contact, path: '/crm/leads' },
      { label: 'Customers', icon: Users, path: '/crm/customers' },
      { label: 'Sales', icon: Receipt, path: '/sales' },
      { label: 'Installments', icon: Wallet, path: '/installments' },
    ],
  },
  {
    label: 'Finance',
    icon: Landmark,
    items: [
      { label: 'Accounts', icon: Landmark, path: '/finance/accounts' },
      { label: 'Transactions', icon: ArrowLeftRight, path: '/finance/transactions' },
      { label: 'Finance Reports', icon: PieChart, path: '/finance/reports' },
    ],
  },
  { label: 'Reports', icon: ClipboardList, path: '/reports' },
  { label: 'Documents', icon: FileText, path: '/documents' },
  { label: 'Legal', icon: Scale, path: '/legal' },
  {
    label: 'HR',
    icon: Briefcase,
    items: [
      { label: 'Employees', icon: Briefcase, path: '/hr/employees' },
      { label: 'Leave Requests', icon: CalendarOff, path: '/hr/leave-requests' },
      { label: 'Payroll', icon: Wallet, path: '/hr/payroll' },
    ],
  },
  {
    label: 'Agents',
    icon: UserSquare2,
    items: [
      { label: 'Agents', icon: UserSquare2, path: '/agents' },
      { label: 'Commission Payments', icon: Receipt, path: '/agents/commission-payments' },
    ],
  },
  { label: 'Users', icon: UserCog, path: '/users' },
  { label: 'Administration', icon: ShieldCheck, path: '/administration' },
]

const helpItems: NavItem[] = [{ label: 'User Manual', icon: BookOpen, path: '/manual' }]

function renderNavItem({ label, icon: Icon, path, end }: NavItem, nested = false) {
  return path ? (
    <NavLink
      key={label}
      to={path}
      end={end}
      className={({ isActive }) =>
        cn(
          'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
          nested && 'py-1.5 pl-9 text-sm',
          isActive
            ? 'bg-sidebar-primary text-sidebar-primary-foreground'
            : 'text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
        )
      }
    >
      <Icon className="size-4" />
      {label}
    </NavLink>
  ) : (
    <span
      key={label}
      className={cn(
        'flex cursor-not-allowed items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-sidebar-foreground/40',
        nested && 'py-1.5 pl-9 text-sm',
      )}
    >
      <Icon className="size-4" />
      {label}
    </span>
  )
}

function NavGroupItem({ group, currentPath }: { group: NavGroup; currentPath: string }) {
  const hasActiveChild = group.items.some((item) => item.path && currentPath.startsWith(item.path))
  const [open, setOpen] = useState(hasActiveChild)

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className={cn(
          'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
          hasActiveChild && !open
            ? 'text-sidebar-foreground'
            : 'text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
        )}
      >
        <group.icon className="size-4" />
        <span className="flex-1 text-left">{group.label}</span>
        <ChevronDown className={cn('size-4 shrink-0 transition-transform', open && 'rotate-180')} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.15, ease: 'easeOut' }}
            className="overflow-hidden"
          >
            <div className="flex flex-col gap-1 py-1">
              {group.items.map((item) => renderNavItem(item, true))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export function Sidebar() {
  const { pathname } = useLocation()

  return (
    <aside className="flex h-svh w-64 shrink-0 flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex h-16 shrink-0 items-center px-6 text-lg font-semibold">LandFlow ERP</div>
      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto px-3">
        {navEntries.map((entry) =>
          isGroup(entry) ? (
            <NavGroupItem key={entry.label} group={entry} currentPath={pathname} />
          ) : (
            renderNavItem(entry)
          ),
        )}
      </nav>
      <div className="flex shrink-0 flex-col gap-1 border-t border-sidebar-border px-3 py-3">
        {helpItems.map((item) => renderNavItem(item))}
      </div>
    </aside>
  )
}
