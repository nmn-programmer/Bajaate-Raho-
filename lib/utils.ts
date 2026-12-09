/*
 * Provide utils logic for utils.ts.
 * Keep this utils.ts behavior reusable across the app.
 * Used by `components/player/SeekBar.tsx`, `components/player/VolumeSlider.tsx`.
 */

import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
