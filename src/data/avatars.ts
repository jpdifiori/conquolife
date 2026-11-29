/* ==========================================================================
   Avatar Gallery — Pre-made avatars for profile selection
   ========================================================================== */

export interface Avatar {
  id: string;
  emoji: string;
  bgColor: string;
  label: string;
}

export const AVATARS: Avatar[] = [
  { id: 'av-1', emoji: '😊', bgColor: '#FFE0B2', label: 'Sonrisa' },
  { id: 'av-2', emoji: '🦊', bgColor: '#FFCCBC', label: 'Zorro' },
  { id: 'av-3', emoji: '🌸', bgColor: '#F8BBD0', label: 'Flor' },
  { id: 'av-4', emoji: '🌊', bgColor: '#B3E5FC', label: 'Ola' },
  { id: 'av-5', emoji: '🔥', bgColor: '#FFAB91', label: 'Fuego' },
  { id: 'av-6', emoji: '🌿', bgColor: '#C8E6C9', label: 'Planta' },
  { id: 'av-7', emoji: '⭐', bgColor: '#FFF9C4', label: 'Estrella' },
  { id: 'av-8', emoji: '🎯', bgColor: '#D1C4E9', label: 'Objetivo' },
  { id: 'av-9', emoji: '🚀', bgColor: '#B2DFDB', label: 'Cohete' },
  { id: 'av-10', emoji: '🦋', bgColor: '#E1BEE7', label: 'Mariposa' },
  { id: 'av-11', emoji: '🌈', bgColor: '#DCEDC8', label: 'Arcoiris' },
  { id: 'av-12', emoji: '💎', bgColor: '#B2EBF2', label: 'Diamante' },
];
