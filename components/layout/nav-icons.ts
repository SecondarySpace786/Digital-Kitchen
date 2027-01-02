import {
  AlarmClock, Archive, ArrowLeftRight, BarChart3, Bell, Bike, Boxes, Briefcase, Building2, CalendarCheck, CalendarOff,
  ChartColumn, ChefHat, ClipboardCheck, ClipboardList, Cog, ConciergeBell, CookingPot, CreditCard, Factory, FlaskConical,
  Gift, Globe, HandCoins, HeartHandshake, HelpCircle, Info, Landmark, Layers, LayoutDashboard, ListChecks, Map, MessageSquareHeart, Package,
  QrCode, Receipt, RefreshCw, Recycle, ShieldCheck, ShoppingBag, SlidersHorizontal, Sparkles, Star, Truck, UserCheck, Users,
  UtensilsCrossed, Vault, Wallet, Warehouse, Wifi,
} from "lucide-react";
import type { NavSection } from "@/lib/navigation/items";

export type NavIcon = React.ComponentType<{ className?: string }>;

const ICONS: Record<string, NavIcon> = {
  alarm: AlarmClock, archive: Archive, arrows: ArrowLeftRight, bag: ShoppingBag, bank: Landmark, bell: ConciergeBell,
  bike: Bike, boxes: Boxes, briefcase: Briefcase, building: Building2, calendar: CalendarCheck, card: CreditCard,
  chart: BarChart3, checklist: ListChecks, chef: ChefHat, clipboard: ClipboardList, clipboardCheck: ClipboardCheck,
  cog: Cog, coins: HandCoins, columns: ChartColumn, customer: UserCheck, dashboard: LayoutDashboard, drawer: Vault,
  heart: HeartHandshake, factory: Factory, flask: FlaskConical, gift: Gift, globe: Globe, help: HelpCircle, info: Info, layers: Layers, leave: CalendarOff,
  map: Map, package: Package, pot: CookingPot, qr: QrCode, receipt: Receipt, recycle: Recycle, review: MessageSquareHeart,
  shield: ShieldCheck, sliders: SlidersHorizontal, sparkles: Sparkles, sync: RefreshCw, truck: Truck, users: Users, utensils: UtensilsCrossed,
  wallet: Wallet, warehouse: Warehouse, wifi: Wifi,
};

export const navIcon = (name: string): NavIcon => ICONS[name] ?? Bell;

/** Icons that stand for a whole group on the collapsed rail. */
export const GROUP_ICONS: Partial<Record<NavSection | "favourites", NavIcon>> = {
  favourites: Star,
  organization: Building2,
  service: ConciergeBell,
  menu: UtensilsCrossed,
  customers: UserCheck,
  inventory: Package,
  finance: Wallet,
  workforce: Users,
  marketing: Sparkles,
  reports: BarChart3,
  help: HelpCircle,
};
