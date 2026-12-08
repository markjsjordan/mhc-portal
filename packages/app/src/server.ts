/**
 * MHC Portal API Server
 * 
 * Main Express application that integrates all vertical route handlers
 */

// Load environment variables FIRST, before any other imports
import dotenv from "dotenv";
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
dotenv.config({ path: join(__dirname, '../../../.env'), quiet: true });

// Initialize error tracking EARLY (before other imports that might throw)
// Skip initialization during test imports (when VERCEL env is set) or in test mode
import { initializeErrorTracking } from '@folkcare/core';
if (process.env.VERCEL !== '1' && process.env.NODE_ENV !== 'test' && process.env.VITEST !== 'true') {
  initializeErrorTracking();
}

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { requestLogger, metricsMiddleware, sanitizeInput, AuthBypassDetector } from '@folkcare/core';
import { authContextMiddleware } from './middleware/auth-context';
import { errorHandler, notFoundHandler } from './middleware/error-handler';
import { securityHeaders } from './middleware/security-headers';
import { configureCsrfProtection } from './middleware/csrf';
import { generalApiLimiter } from './middleware/rate-limit';
import { demoReadOnlyMiddleware } from './middleware/demo-read-only';
import { dataEgressControl, restrictReferrerPolicy, validateExternalServiceConfig } from './middleware/data-egress-control';
import { initializeDatabase, getDatabase } from '@folkcare/core';
import { initCacheService } from '@folkcare/core/service/cache.service';
import { setupRoutes } from './routes/index';
import { createHealthRouter } from './routes/health.js';
import { swaggerSpec } from './config/swagger';

const app = express();
const PORT = Number(process.env['PORT'] ?? 3000);
const NODE_ENV = process.env['NODE_ENV'] ?? 'development';

// Trust proxy when behind reverse proxy (Vercel, etc.)
// This allows Express to correctly read X-Forwarded-* headers for rate limiting and logging
// IMPORTANT: Set to 1 (not true) to prevent IP spoofing - only trust the first proxy hop
// See: https://express-rate-limit.github.io/ERR_ERL_PERMISSIVE_TRUST_PROXY/
app.set('trust proxy', 1);

/**
 * Initialize database connection
 * Supports both DATABASE_URL (Vercel) and individual config (local dev)
 */
export function initDb(): ReturnType<typeof initializeDatabase> {
  // Check for DATABASE_URL first (Vercel/production style)
  const databaseUrl = process.env['DATABASE_URL'];
  
  if (databaseUrl !== undefined && databaseUrl !== '') {
    console.log('Using DATABASE_URL for connection');
    // Parse DATABASE_URL (format: postgresql://user:***@host:port/db?sslmode=require)
    const url = new globalThis.URL(databaseUrl);
    const port = Number(url.port);
    const sslmode = url.searchParams.get('sslmode') ?? '';
    const dbConfig = {
      host: url.hostname,
      port: port !== 0 ? port : 5432,
      database: url.pathname.slice(1), // Remove leading /
      user: url.username,
      password: url.password,
      ssl:
        ['require', 'verify-ca', 'verify-full'].includes(sslmode) ||
        process.env.NODE_ENV === 'production',
      max: 20,
      idleTimeoutMillis: 30000,
    };
    
    console.log('Database config:', { 
      host: dbConfig.host, 
      port: dbConfig.port, 
      database: dbConfig.database, 
      user: dbConfig.user, 
      ssl: dbConfig.ssl,
      hasPassword: Boolean(dbConfig.password)
    });
    try {
      return initializeDatabase(dbConfig);
    } catch (error) {
      console.error('Failed to initialize database with DATABASE_URL:', error);
      throw error;
    }
  }
  
  // Fall back to individual environment variables
  const dbPassword = process.env['DB_PASSWORD'];
  if (dbPassword === undefined) {
    throw new Error('DATABASE_URL or DB_PASSWORD environment variable is required');
  }

  const dbConfig = {
    host: process.env['DB_HOST'] ?? 'localhost',
    port: Number(process.env['DB_PORT'] ?? 5432),
    database: process.env['DB_NAME'] ?? 'folkcare',
    user: process.env['DB_USER'] ?? 'postgres',
    password: dbPassword,
    ssl: process.env['DB_SSL'] === 'true' || process.env['NODE_ENV'] === 'production',
    max: 20,
    idleTimeoutMillis: 30000,
  };

  console.log(`Initializing database: ${dbConfig.host}:${dbConfig.port}/${dbConfig.database}`);
  try {
    return initializeDatabase(dbConfig);
  } catch (error) {
    console.error('Failed to initialize database with DB_* variables:', error);
    throw error;
  }
}

// eslint-disable-next-line unicorn/better-regex, security/detect-unsafe-regex
const ALLOWED_VERCEL_ORIGIN_REGEX = /^https:\/\/(folk-care|mhc-portal|mhc-family-portal)(-[a-z0-9-]+)?\.vercel\.app$/;

/**
 * Validate whether a request Origin is allowed by CORS policy
 */
export function isOriginAllowed(
  origin: string | undefined,
  allowedOrigins: string[],
  nodeEnv: string = process.env['NODE_ENV'] ?? 'development'
): boolean {
  // Allow requests with no origin (mobile apps, curl, etc.)
  if (typeof origin !== 'string') {
    return true;
  }

  // In development, allow all origins
  if (nodeEnv === 'development') {
    return true;
  }

  // Allow organization's Vercel preview/production deployments only
  if (ALLOWED_VERCEL_ORIGIN_REGEX.test(origin)) {
    return true;
  }

  // Allow exact matches in configured CORS_ORIGIN (never wildcard '*')
  if (allowedOrigins.length > 0 && allowedOrigins.some((allowed) => allowed !== '*' && allowed === origin)) {
    return true;
  }

  return false;
}

/**
 * Configure Express middleware
 */
function setupMiddleware(): void {
  // Note: Sentry request tracking is handled via expressIntegration in initializeErrorTracking

  // Security headers - use default secure configuration
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        scriptSrc: ["'self'"],
        imgSrc: ["'self'", "data:", "https:"],
      },
    },
  }));

  // Additional security headers (complements helmet)
  app.use(securityHeaders);

  // HIPAA-005: Third-party data egress control
  app.use(dataEgressControl);

  // HIPAA-005: Strict referrer policy to prevent PHI leakage
  app.use(restrictReferrerPolicy);

  // CORS - restrict to allowed origins in production
  const allowedOrigins = process.env['CORS_ORIGIN']?.split(',').map(o => o.trim()).filter(Boolean) ?? [];

  app.use(cors({
    origin: (origin, callback) => {
      const currentNodeEnv = process.env['NODE_ENV'] ?? NODE_ENV;
      if (isOriginAllowed(origin, allowedOrigins, currentNodeEnv)) {
        callback(null, true);
        return;
      }

      // If not in allowedOrigins and not an approved Vercel domain, block
      console.warn(`⚠️  Origin ${origin ?? 'unknown'} not allowed by CORS`);
      callback(new Error(`Origin ${origin ?? 'unknown'} not allowed by CORS`), false);
    },
    credentials: true,
  }));

  // Request logging with structured logging (Pino)
  app.use(requestLogger);

  // Metrics collection
  app.use(metricsMiddleware);

  // HIPAA-012: Apply rate limiting BEFORE body parsing to prevent pre-auth DoS
  app.use('/api', generalApiLimiter);

  // Body parsing with safe 256kb limit for pre-auth protection
  app.use(express.json({ limit: '256kb' }));
  app.use(express.urlencoded({ extended: true, limit: '256kb' }));

  // Input sanitization (prevent XSS)
  app.use(sanitizeInput);

  // HIPAA-002: Auth bypass detection & mock auth route blocking
  app.use(AuthBypassDetector.blockBypassAttempts);
  app.use(AuthBypassDetector.blockMockAuthRoutes);

  // CSRF protection
  configureCsrfProtection(app);

  // User context extraction
  app.use(authContextMiddleware);

  // Demo read-only mode (blocks writes for demo accounts)
  // Must be after authContextMiddleware to have user info
  app.use(demoReadOnlyMiddleware);
}

/**
 * Setup API routes
 */
async function setupApiRoutes(): Promise<void> {
  const db = getDatabase();

  // Root endpoint - API overview
  app.get('/', (_req, res) => {
    res.json({
      name: 'MHC Portal API',
      version: '0.1.0',
      environment: NODE_ENV,
      endpoints: {
        health: '/health',
        api: '/api',
        clients: '/api/clients',
        carePlans: '/api/care-plans',
      },
      documentation: 'http://localhost:3000/api-docs',
    });
  });

  // API version info
  app.get('/api', (_req, res) => {
    res.json({
      name: 'MHC Portal API',
      version: '0.1.0',
      environment: NODE_ENV,
    });
  });

  // Swagger documentation
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

  // Swagger JSON endpoint
  app.get('/api-docs.json', (_req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.send(swaggerSpec);
  });

  // Setup vertical routes
  await setupRoutes(app, db);

  // 404 handler
  app.use(notFoundHandler);

  // Error handler (must be last)
  app.use(errorHandler);

  // Note: Sentry error handler is initialized separately in production via initializeErrorTracking()
}

/**
 * Create and configure the Express app (for Vercel serverless)
 */
export async function createApp(): Promise<express.Express> {
  console.log(`Initializing MHC Portal API (${NODE_ENV})`);

  // HIPAA-005: Validate external service configurations on startup
  validateExternalServiceConfig();

  console.log('Environment variables:', {
    DB_HOST: process.env['DB_HOST'],
    DB_PORT: process.env['DB_PORT'],
    DB_NAME: process.env['DB_NAME'],
    DB_USER: process.env['DB_USER'],
    DB_PASSWORD: process.env['DB_PASSWORD'] !== undefined && process.env['DB_PASSWORD'] !== '' ? '***' : 'NOT SET',
    DATABASE_URL: process.env['DATABASE_URL'] !== undefined && process.env['DATABASE_URL'] !== '' ? '***' : 'NOT SET',
  });

  // Initialize database
  console.log('Calling initDb()...');
  const db = initDb();
  console.log('Database initialized successfully');

  // Check database connection
  const isHealthy = await db.healthCheck();
  if (isHealthy !== true) {
    throw new Error('Database health check failed');
  }
  console.log('Database connection established');

  // Initialize cache service
  const redisUrl = process.env['REDIS_URL'];
  if (redisUrl !== undefined && redisUrl !== '') {
    try {
      const url = new globalThis.URL(redisUrl);
      const cacheConfig = {
        host: url.hostname,
        port: Number(url.port) !== 0 ? Number(url.port) : 6379,
        password: url.password !== '' ? url.password : undefined,
        ttl: 300, // 5 minutes default
        useTLS: redisUrl.startsWith('rediss://'),
      };
      await initCacheService(cacheConfig);
      console.log('Cache service initialized with Redis');
    } catch (error) {
      console.warn('Failed to initialize Redis cache, using in-memory cache:', error);
      await initCacheService();
    }
  } else {
    // No Redis configured, use in-memory cache
    await initCacheService();
    console.log('Cache service initialized with in-memory cache');
  }

  // Register health check route BEFORE hardening middleware
  // This ensures /health (and /api/health alias) remain accessible even if environment validation fails
  const healthRouter = createHealthRouter(db);
  app.use('/health', healthRouter);
  app.use('/api/health', healthRouter);
  console.log('✓ Health check routes registered at /health and /api/health (before hardening middleware)');

  // Setup middleware and routes
  setupMiddleware();
  await setupApiRoutes();

  return app;
}



/**
 * Start the server (for local development)
 */
async function start(): Promise<void> {
  try {
    console.log(`Starting MHC Portal API Server (${NODE_ENV})`);
    
    await createApp();

    // Start listening
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`\n✅ Server running on port ${PORT}`);
      console.log(`   Environment: ${NODE_ENV}`);
      console.log(`   Health check: http://0.0.0.0:${PORT}/health`);
      console.log(`   API docs: http://0.0.0.0:${PORT}/api-docs\n`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

/**
 * Graceful shutdown
 */
process.on('SIGTERM', () => {
  console.log('\nReceived SIGTERM, shutting down gracefully...');
  void (async () => {
    const db = getDatabase();
    await db.close();
    process.exit(0);
  })();
});

process.on('SIGINT', () => {
  console.log('\nReceived SIGINT, shutting down gracefully...');
  void (async () => {
    const db = getDatabase();
    await db.close();
    process.exit(0);
  })();
});

// Only start the server if this file is run directly (not imported)
// This allows Vercel to import createApp() without starting a server
// Check if running in Vercel or test environment
const isVercel = process.env['VERCEL'] !== undefined || process.env['VERCEL_ENV'] !== undefined;
const isTest = process.env['NODE_ENV'] === 'test' || process.env['VITEST'] === 'true';

if (!isVercel && !isTest) {
  // Not in Vercel or test environment, start the server for local development
  void start().catch(console.error);
}
