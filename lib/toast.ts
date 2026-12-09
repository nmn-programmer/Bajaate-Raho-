/*
 * Provide toast logic for toast.ts.
 * Keep this toast.ts behavior reusable across the app.
 * Used by `components/RightContextPanel.tsx`, `components/ai/model-picker/ModelIdBuilder.tsx`.
 */

import { toast } from 'sonner';

export { toast };
export const notify = {
  success: (title: string, description?: string) => toast.success(title, { description }),
  error: (title: string, description?: string) => toast.error(title, { description }),
  info: (title: string, description?: string) => toast.info(title, { description }),
  warning: (title: string, description?: string) => toast.warning(title, { description }),
  warn: (title: string, description?: string) => toast.warning(title, { description }),
};
