import {
  Briefcase, FlaskConical, HandHeart, GraduationCap, Trophy, BookOpen, Users, Home, LifeBuoy, CalendarDays,
  type LucideIcon,
} from 'lucide-react';
import type { Category } from './types';

export const CATEGORY_META: Record<Category, { color: string; Icon: LucideIcon }> = {
  internship: { color: '#2563eb', Icon: Briefcase },
  research: { color: '#7c3aed', Icon: FlaskConical },
  volunteering: { color: '#059669', Icon: HandHeart },
  scholarship: { color: '#d97706', Icon: GraduationCap },
  competition: { color: '#dc2626', Icon: Trophy },
  education_program: { color: '#0891b2', Icon: BookOpen },
  tutoring: { color: '#4f46e5', Icon: Users },
  community_resource: { color: '#0d9488', Icon: Home },
  support_service: { color: '#be185d', Icon: LifeBuoy },
  event: { color: '#a16207', Icon: CalendarDays },
};

export function CategoryIcon({ category, size = 16 }: { category: Category; size?: number }) {
  const meta = CATEGORY_META[category];
  if (!meta) return null;
  const { Icon, color } = meta;
  return <Icon size={size} color={color} aria-hidden="true" strokeWidth={2} />;
}
