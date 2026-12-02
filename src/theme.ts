import { useColorScheme } from 'react-native';

const light = {
  background: '#F7F6F3',
  surface: '#FFFFFF',
  text: '#1F2328',
  textMuted: '#6B7078',
  border: '#E4E2DD',
  accent: '#2F7D6D', // calm teal-green
  accentText: '#FFFFFF',
  danger: '#C2413A',
  overdue: '#B5532E',
};

const dark: typeof light = {
  background: '#121417',
  surface: '#1C1F23',
  text: '#ECEDEE',
  textMuted: '#9BA1A6',
  border: '#2C3035',
  accent: '#5BB5A2',
  accentText: '#0E1412',
  danger: '#E5675F',
  overdue: '#E08A5F',
};

export type Theme = typeof light;

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? dark : light;
}

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 };
