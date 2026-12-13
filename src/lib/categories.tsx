import {
  Briefcase, FlaskConical, HandHeart, GraduationCap, Trophy, BookOpen, Users, Home, LifeBuoy, CalendarDays,
  Medal, Sun, UserRoundCheck, Award, Wrench, Landmark, Flag, Lightbulb, TrendingUp, Presentation, Mic,
  Sprout, Gift, Plane,
  type LucideIcon,
} from 'lucide-react';
import type { Category } from './types';

export const CATEGORY_META: Record<Category, { color: string; Icon: LucideIcon }> = {
  internship: { color: '#2563eb', Icon: Briefcase },
  research: { color: '#7c3aed', Icon: FlaskConical },
  summer_program: { color: '#0e7490', Icon: Sun },
  competition: { color: '#dc2626', Icon: Trophy },
  olympiad: { color: '#b91c1c', Icon: Medal },
  scholarship: { color: '#d97706', Icon: GraduationCap },
  volunteering: { color: '#059669', Icon: HandHeart },
  mentorship: { color: '#6d28d9', Icon: UserRoundCheck },
  fellowship: { color: '#9333ea', Icon: Award },
  apprenticeship: { color: '#1d4ed8', Icon: Wrench },
  youth_council: { color: '#047857', Icon: Landmark },
  leadership: { color: '#15803d', Icon: Flag },
  entrepreneurship: { color: '#c2410c', Icon: Lightbulb },
  career_development: { color: '#334155', Icon: TrendingUp },
  workshop: { color: '#0369a1', Icon: Presentation },
  conference: { color: '#7e22ce', Icon: Mic },
  education_program: { color: '#0891b2', Icon: BookOpen },
  tutoring: { color: '#4f46e5', Icon: Users },
  exchange: { color: '#be123c', Icon: Plane },
  community_project: { color: '#0f766e', Icon: Sprout },
  grant_award: { color: '#a16207', Icon: Gift },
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
