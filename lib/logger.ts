/**
 * Standardized Centralized Logger
 * Suppresses debug / verbose logs in production mode while preserving error telemetry.
 */

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const isProduction = process.env.NODE_ENV === 'production';

class Logger {
  private isEnabled(level: LogLevel): boolean {
    if (level === 'error' || level === 'warn') return true;
    if (isProduction) {
      if (typeof window !== 'undefined' && (window as any).__ENABLE_DEBUG_LOGS__) {
        return true;
      }
      return false;
    }
    return true;
  }

  debug(message: string, ...args: any[]): void {
    if (this.isEnabled('debug')) {
      console.debug(`[BajaateRaho:DEBUG] ${message}`, ...args);
    }
  }

  info(message: string, ...args: any[]): void {
    if (this.isEnabled('info')) {
      console.info(`[BajaateRaho:INFO] ${message}`, ...args);
    }
  }

  warn(message: string, ...args: any[]): void {
    if (this.isEnabled('warn')) {
      console.warn(`[BajaateRaho:WARN] ${message}`, ...args);
    }
  }

  error(message: string, ...args: any[]): void {
    if (this.isEnabled('error')) {
      console.error(`[BajaateRaho:ERROR] ${message}`, ...args);
    }
  }
}

export const logger = new Logger();
