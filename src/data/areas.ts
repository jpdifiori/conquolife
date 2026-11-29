/* ==========================================================================
   Areas — Built-in + User-Created Categories Registry (Single Source of Truth)
   ========================================================================== */

import type { UserCategory } from '../types/conquo';

export interface Area {
  id: string;
  name: string;
  description: string;
  color: string;
  icon?: string;
  isCustom?: boolean;
  categoryId?: string;
}

export const AREAS: Area[] = [
  {
    id: 'relaciones',
    name: 'Relaciones',
    description: 'Tus vínculos en los ámbitos de pareja, familia, amistades y trabajo.',
    color: '#D2B3FF',
    icon: 'chat-bubbles',
  },
  {
    id: 'bienestar',
    name: 'Bienestar',
    description: 'Aspectos sobre tu salud física y mental, tiempo libre y desarrollo personal.',
    color: '#D2B3FF',
    icon: 'heart',
  },
  {
    id: 'finanzas',
    name: 'Finanzas',
    description: 'Gestión de tus ingresos económicos, gastos, ahorros e inversiones.',
    color: '#D2B3FF',
    icon: 'coin',
  },
];

/** Merges the 3 foundational Conquo areas with any custom categories created by the user */
export function buildAllAreas(customCategories: UserCategory[] = []): Area[] {
  const merged: Area[] = [...AREAS];
  for (const cat of customCategories) {
    if (!merged.some(a => a.id === cat.slug)) {
      merged.push({
        id: cat.slug,
        name: cat.name,
        description:
          cat.description?.trim() ||
          `Objetivos y hábitos conscientes personalizados para tu área de ${cat.name}.`,
        color: cat.color || '#9664F4',
        icon: cat.icon || 'sparkle-star',
        isCustom: true,
        categoryId: cat.id,
      });
    }
  }
  return merged;
}
