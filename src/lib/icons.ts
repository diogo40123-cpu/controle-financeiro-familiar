/**
 * Ícones disponíveis para categorias (Lucide). A chave é o nome salvo no banco.
 * Importamos só uma seleção para o app continuar leve.
 */
import {
  Apple, Baby, Banknote, Bath, Beer, Bike, Bone, Book, Brain, Briefcase, Building, Bus, Cake, Car, Cat,
  CirclePlus, Cloud, Coffee, CreditCard, Dog, Droplet, Dumbbell, Ellipsis, FaceSlightlySmiling, FileText,
  Film, Flame, Fuel, Gamepad2, Gem, Gift, Glasses, GraduationCap, Hammer, HandHeart, Headphones,
  HeartHandshake, HeartPulse, Hospital, House, KeyRound, Landmark, Laptop, Newspaper, Package, Palette,
  ParkingMeter, PartyPopper, PawPrint, Phone, PiggyBank, Pill, Pizza, Plane, PlugZap, Receipt, Repeat,
  School, Scissors, Shield, Shirt, ShoppingBag, ShoppingCart, Smartphone, Sofa, Sparkles, Stethoscope,
  Store, Syringe, Tag, Ticket, TreePine, TrendingUp, Tv, Undo2, Utensils, Volleyball, Wallet, Wifi,
  Wrench, Zap, type LucideIcon,
} from 'lucide-react'

export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  tag: Tag, house: House, 'plug-zap': PlugZap, zap: Zap, droplet: Droplet, flame: Flame, wifi: Wifi,
  phone: Phone, wrench: Wrench, hammer: Hammer, sofa: Sofa, bath: Bath, 'shopping-cart': ShoppingCart,
  'shopping-bag': ShoppingBag, apple: Apple, coffee: Coffee, utensils: Utensils, pizza: Pizza, beer: Beer,
  fuel: Fuel, car: Car, bus: Bus, bike: Bike, 'parking-meter': ParkingMeter, 'file-text': FileText,
  shield: Shield, 'heart-pulse': HeartPulse, stethoscope: Stethoscope, hospital: Hospital, pill: Pill,
  syringe: Syringe, 'face-slightly-smiling': FaceSlightlySmiling, brain: Brain, glasses: Glasses,
  dumbbell: Dumbbell, shirt: Shirt, sparkles: Sparkles, gem: Gem, 'party-popper': PartyPopper, film: Film,
  ticket: Ticket, 'gamepad-2': Gamepad2, gift: Gift, cake: Cake, 'graduation-cap': GraduationCap,
  book: Book, school: School, palette: Palette, plane: Plane, 'tree-pine': TreePine, tv: Tv,
  headphones: Headphones, cloud: Cloud, smartphone: Smartphone, laptop: Laptop, newspaper: Newspaper,
  repeat: Repeat, baby: Baby, volleyball: Volleyball, bone: Bone, 'paw-print': PawPrint, dog: Dog, cat: Cat,
  scissors: Scissors, landmark: Landmark, 'hand-heart': HandHeart, banknote: Banknote, building: Building,
  'credit-card': CreditCard, wallet: Wallet, 'piggy-bank': PiggyBank, package: Package, ellipsis: Ellipsis,
  briefcase: Briefcase, receipt: Receipt, 'undo-2': Undo2, 'trending-up': TrendingUp, 'key-round': KeyRound,
  store: Store, 'heart-handshake': HeartHandshake, 'circle-plus': CirclePlus,
}

export const iconFor = (name: string): LucideIcon => CATEGORY_ICONS[name] ?? Tag

/** Paleta sugerida no seletor de cor (contraste ok em fundo claro e escuro). */
export const CATEGORY_COLORS = [
  '#dc2626', '#ea580c', '#ca8a04', '#65a30d', '#16a34a', '#059669', '#0d9488', '#0891b2',
  '#0284c7', '#2563eb', '#4f46e5', '#7c3aed', '#9333ea', '#c026d3', '#db2777', '#e11d48',
  '#475569', '#78716c',
]
