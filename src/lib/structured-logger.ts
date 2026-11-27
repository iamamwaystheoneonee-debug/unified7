import fs from 'fs';
import path from 'path';

export interface LogContext {
  correlationId?: string;
  userId?: string;
  requestId?: string;
  sessionId?: string;
  operationType?: string;
  timestamp?: string;
  [key: string]: any;
}

export interface LogEntry {
  level: 'DEBUG' | 'INFO' | 'WARN' | 'ERROR' | 'CRITICAL';
  message: string;
  context: LogContext;
  stack?: string;
  service: string;
  timestamp: string;
}

const REDACTED = '[REDACTED]';
const SENSITIVE_KEY = /(?:secret|password|passwd|api[_-]?key|access[_-]?token|refresh[_-]?token|authorization|cookie|private[_-]?key|seed|mnemonic|credential)/i;
const SENSITIVE_VALUE_PATTERNS = [
  /\bBearer\s+[A-Za-z0-9._~+\/-]+=*/gi,
  /\b(?:sk|pk|api|cdp)_[A-Za-z0-9_-]{8,}\b/gi,
  /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g,
  /(https?:\/\/[^\s?]+)\?[^\s]*/gi,
];

function redactString(value: string): string {
  let output = value;
  for (const pattern of SENSITIVE_VALUE_PATTERNS) {
    output = output.replace(pattern, (match) => {
      if (pattern === SENSITIVE_VALUE_PATTERNS[4]) return match.split('?')[0] + '?[REDACTED]';
      return REDACTED;
    });
  }
  return output;
}

function sanitizeLogValue(value: any, depth = 0): any {
  if (depth > 8) return '[MAX_DEPTH]';
  if (typeof value === 'string') return redactString(value);
  if (value instanceof Error) {
    return { name: value.name, message: redactString(value.message), stack: value.stack ? redactString(value.stack) : undefined };
  }
  if (Array.isArray(value)) return value.slice(0, 100).map(item => sanitizeLogValue(item, depth + 1));
  if (value && typeof value === 'object') {
    const sanitized: Record<string, any> = {};
    for (const [key, child] of Object.entries(value).slice(0, 100)) {
      sanitized[key] = SENSITIVE_KEY.test(key) ? REDACTED : sanitizeLogValue(child, depth + 1);
    }
    return sanitized;
  }
  return value;
}

export class StructuredLogger {
  private service: string;
  private context: LogContext = {};
  private logFile?: string;

  constructor(service: string, context?: LogContext, logFile?: string) {
    this.service = service;
    this.context = context || {};
    this.logFile = logFile;
  }

  private formatEntry(level: string, message: string, meta: any = {}): LogEntry {
    return {
      level: level as any,
      message: redactString(message),
      context: sanitizeLogValue({ ...this.context, ...meta }),
      service: this.service,
      timestamp: new Date().toISOString()
    };
  }

  private writeLog(entry: LogEntry) {
    const jsonLog = JSON.stringify(entry);
    const consolePrefix = `[${entry.timestamp}] [${entry.service}] [${entry.level}]`;
    console.log(`${consolePrefix} ${entry.message}`, entry.context);

    if (this.logFile) {
      try {
        fs.appendFileSync(this.logFile, jsonLog + '\n', 'utf-8');
      } catch (err) {
        console.error('Failed to write to log file:', sanitizeLogValue(err));
      }
    }
  }

  debug(message: string, meta?: any) { this.writeLog(this.formatEntry('DEBUG', message, meta)); }
  info(message: string, meta?: any) { this.writeLog(this.formatEntry('INFO', message, meta)); }
  warn(message: string, meta?: any) { this.writeLog(this.formatEntry('WARN', message, meta)); }
  error(message: string, meta?: any) { this.writeLog(this.formatEntry('ERROR', message, meta)); }
  critical(message: string, meta?: any) { this.writeLog(this.formatEntry('CRITICAL', message, meta)); }

  withContext(context: LogContext): StructuredLogger {
    return new StructuredLogger(this.service, { ...this.context, ...context }, this.logFile);
  }
}

export function createStructuredLogger(service: string, context?: LogContext): StructuredLogger {
  const logFile = process.env.LOG_FILE_PATH
    ? path.join(process.env.LOG_FILE_PATH, `${service}-${new Date().toISOString().split('T')[0]}.jsonl`)
    : undefined;
  return new StructuredLogger(service, context, logFile);
}
