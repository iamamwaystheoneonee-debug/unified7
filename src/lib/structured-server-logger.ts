/**
 * Production Structured Server Logger & Correlation Engine
 * Formats structured JSON log payloads with correlation IDs, sanitized fields, and UTC timestamps.
 */

export interface StructuredLogPayload {
  timestamp?: string;
  level: 'INFO' | 'WARN' | 'ERROR' | 'DEBUG';
  service?: string;
  module: string;
  environment?: string;
  correlationId?: string;
  operation: string;
  provider?: string;
  latencyMs?: number;
  status?: string;
  statusCode?: number;
  details?: string;
  metadata?: Record<string, any>;
}

export function sanitizeLogData(data: any): any {
  if (!data || typeof data !== 'object') return data;
  const clone = Array.isArray(data) ? [...data] : { ...data };

  const SENSITIVE_KEYS = [
    'password', 'passwordHash', 'token', 'jwt', 'secret', 'privateKey',
    'seedPhrase', 'authorization', 'apiKey', 'cvv', 'pin', 'ssn'
  ];

  for (const key of Object.keys(clone)) {
    if (SENSITIVE_KEYS.some(s => key.toLowerCase().includes(s.toLowerCase()))) {
      clone[key] = '[REDACTED_ENCLAVE_SECRET]';
    } else if (typeof clone[key] === 'object' && clone[key] !== null) {
      clone[key] = sanitizeLogData(clone[key]);
    }
  }

  return clone;
}

export class ProductionStructuredLogger {
  private serviceName: string;
  private environment: string;

  constructor(serviceName = 'marshall-banking-hub') {
    this.serviceName = serviceName;
    this.environment = process.env.NODE_ENV || 'production';
  }

  public log(payload: StructuredLogPayload) {
    const formatted = {
      timestamp: payload.timestamp || new Date().toISOString(),
      level: payload.level,
      service: this.serviceName,
      module: payload.module,
      environment: this.environment,
      correlationId: payload.correlationId || `corr_${Date.now()}_${Math.random().toString(16).substring(2, 6)}`,
      operation: payload.operation,
      provider: payload.provider || 'internal',
      latencyMs: payload.latencyMs,
      status: payload.status || 'EXECUTED',
      statusCode: payload.statusCode,
      details: payload.details,
      metadata: payload.metadata ? sanitizeLogData(payload.metadata) : undefined
    };

    const jsonString = JSON.stringify(formatted);
    if (payload.level === 'ERROR') {
      console.error(`[${formatted.timestamp}] [${formatted.module}] [ERROR] ${formatted.operation}`, jsonString);
    } else if (payload.level === 'WARN') {
      console.warn(`[${formatted.timestamp}] [${formatted.module}] [WARN] ${formatted.operation}`, jsonString);
    } else {
      console.log(`[${formatted.timestamp}] [${formatted.module}] [INFO] ${formatted.operation}`, jsonString);
    }

    return formatted;
  }

  public info(module: string, operation: string, details?: string, metadata?: Record<string, any>) {
    return this.log({ level: 'INFO', module, operation, details, metadata });
  }

  public warn(module: string, operation: string, details?: string, metadata?: Record<string, any>) {
    return this.log({ level: 'WARN', module, operation, details, metadata });
  }

  public error(module: string, operation: string, details?: string, metadata?: Record<string, any>) {
    return this.log({ level: 'ERROR', module, operation, details, metadata });
  }
}

export const structuredLogger = new ProductionStructuredLogger();
