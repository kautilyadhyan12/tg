import { BarChart3, CalendarClock, CalendarHeart, ClipboardCheck, ClipboardList, Clock, CreditCard, Dumbbell, Globe, LayoutDashboard, Medal, Megaphone, Settings, ShoppingBag, Tags, TrendingDown, Trophy, UserSearch, Users, Wallet } from 'lucide-react';

/** Each console page's icon, the same in the menu, the phone's tabs and More. */
export const PAGE_ICONS = {
  overview: LayoutDashboard,
  members: Users,
  memberships: Tags,
  payments: Wallet,
  sell: ShoppingBag,
  'failed-payments': CreditCard,
  leads: UserSearch,
  page: Globe,
  attendance: ClipboardCheck,
  'at-risk': TrendingDown,
  classes: CalendarClock,
  training: Dumbbell,
  updates: Megaphone,
  events: CalendarHeart,
  plans: ClipboardList,
  leaderboard: Trophy,
  challenges: Medal,
  reports: BarChart3,
  hours: Clock,
  settings: Settings,
};
