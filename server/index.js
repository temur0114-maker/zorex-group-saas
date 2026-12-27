require('dotenv').config();
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const { initDB } = require('./db');
const authRoutes = require('./routes/auth');
const analyticsRoutes = require('./routes/analytics');
const adminRoutes = require('./routes/admin');
const { router: billingRoutes, webhookHandler } = require('./routes/billing');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(helmet({contentSecurityPolicy:{directives:{scriptSrc:["'self'"],scriptSrcAttr:["'unsafe-inline'"],styleSrc:["'self'","'unsafe-inline'"],upgradeInsecureRequests:null}}}));
app.set('trust proxy', 1);
app.disable('x-powered-by');

// MUHIM: Stripe webhook imzosini tekshirish uchun express.json() dan OLDIN raw body olinadi
app.post('/api/billing/webhook', express.raw({ type: 'application/json' }), webhookHandler);

app.use(express.json({ limit: '1mb' }));

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication requests. Please try again later.' }
});

app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/billing', billingRoutes);

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.use('/api', (req, res) => res.status(404).json({error: 'Endpoint not found.'}));
app.use(express.static(path.join(__dirname, '..', 'public')));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));

app.use((err, req, res, next) => {
  console.error('[ZOREX API Error]', err.code || err.name);
  res.status(err.status || 500).json({ error: 'Request could not be processed.' });
});

initDB()
  .then(() => app.listen(PORT, '0.0.0.0', () => console.log(`ZOREX GROUP SaaS running on http://localhost:${PORT}`)))
  .catch(err => {
    console.error('Database init failed:', err);
    process.exit(1);
  });