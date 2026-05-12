// Message status → Badge variant + label/color mappings
// Mirrors Admin-panel/src/constants/statusMaps.js (messageStatusMap subset)
import { COLORS } from './colors.js';

export const messageStatusMap = {
  unread: {
    label: 'غير مقروء',
    color: COLORS.blue,
    bg: `${COLORS.blue}22`,
    variant: 'info',
  },
  read: {
    label: 'مقروء',
    color: COLORS.textSecondary,
    bg: `${COLORS.textSecondary}22`,
    variant: 'default',
  },
  replied: {
    label: 'تمت الإجابة',
    color: COLORS.green,
    bg: `${COLORS.green}22`,
    variant: 'success',
  },
  archived: {
    label: 'مؤرشف',
    color: COLORS.textSecondary,
    bg: `${COLORS.textSecondary}22`,
    variant: 'default',
  },
};
