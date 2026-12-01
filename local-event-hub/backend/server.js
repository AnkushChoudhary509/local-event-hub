require('dotenv').config();
const express = require('express');
const cors = require('cors');
const http = require('http');
const mongoose = require('mongoose');
const { Server } = require('socket.io');

const authRoutes = require('./routes/auth');
const imageRoutes = require('./routes/images');
const buildEventsRouter = require('./routes/events');
const savedRoutes = require('./routes/saved');
const notificationRoutes = require('./routes/notifications');
const organizerRoutes = require('./routes/organizers');
const adminRoutes = require('./routes/admin');
const campaignRoutes = require('./routes/campaigns');
const buildBookingsRouter = require('./routes/bookings');
const couponRoutes = require('./routes/coupons');
const seedAdmin = require('./utils/seedAdmin');
const bootstrap = require('./utils/bootstrap');
const { startWorkers } = require('./utils/queue');
const { startBookingWorker } = require('./utils/bookings');

const app = express();
const server = http.createServer(app);

// Support one or more comma-separated origins, e.g.
// CLIENT_URL=http://localhost:5173,https://my-app.vercel.app
const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',')
  .map((url) => url.trim())
  .filter(Boolean);

const corsOptions = {
  origin: (origin, callback) => {
    // Allow requests with no origin (curl, mobile apps, same-origin)
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
};

const io = new Server(server, { cors: corsOptions });

app.use(cors(corsOptions));
app.use(express.json());

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.use('/api/auth', authRoutes);
app.use('/api/images', imageRoutes);
app.use('/api/events', buildEventsRouter(io));
app.use('/api/saved', savedRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/organizers', organizerRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/campaigns', campaignRoutes);
app.use('/api/bookings', buildBookingsRouter(io));
app.use('/api/coupons', couponRoutes);

// Fallback error handler (e.g. CORS rejection, upload errors)
app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).json({ message: err.message || 'Server error' });
});

io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);
  socket.on('disconnect', () => console.log('Client disconnected:', socket.id));
});

const PORT = process.env.PORT || 5000;

// A real Atlas string is used when set. A missing value (or the untouched
// placeholder from .env.example) means "local mode": start a private MongoDB
// on this computer and keep its data in backend/.local-db so it survives restarts.
function atlasUri() {
  const uri = (process.env.MONGODB_URI || '').trim();
  if (!uri || uri.includes('<') || uri.includes('>')) return null;
  return uri;
}

// If MongoDB Community Server is already installed and running on this
// computer (default port 27017), use it instead of downloading a private copy.
async function detectLocalMongo() {
  const uri = 'mongodb://127.0.0.1:27017/local-event-hub';
  try {
    const conn = await mongoose.createConnection(uri, { serverSelectionTimeoutMS: 1500 }).asPromise();
    await conn.close();
    return uri;
  } catch {
    return null;
  }
}

async function startLocalDb() {
  const path = require('path');
  const fs = require('fs');
  let MongoMemoryServer;
  try {
    ({ MongoMemoryServer } = require('mongodb-memory-server'));
  } catch {
    throw new Error(
      'No MONGODB_URI set and local mode is unavailable. Run "npm install" in backend/, or set MONGODB_URI.'
    );
  }
  const dbPath = path.join(__dirname, '.local-db');
  fs.mkdirSync(dbPath, { recursive: true });
  console.log('No Atlas URI set: starting local database (first run downloads MongoDB, please wait)...');
  const mongod = await MongoMemoryServer.create({
    instance: { dbPath, storageEngine: 'wiredTiger', port: 27018 },
  });
  const shutdown = () => mongod.stop().finally(() => process.exit(0));
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  return mongod.getUri('local-event-hub');
}

// Human-readable label for the connection, based on where the URI really points
function describeUri(uri) {
  if (/^mongodb\+srv:|mongodb\.net/i.test(uri)) return 'MongoDB Atlas (cloud)';
  if (/127\.0\.0\.1|localhost/i.test(uri)) return 'MongoDB on this computer (localhost)';
  return 'MongoDB (custom server)';
}

async function main() {
  // Open the port right away so hosts like Render see the service as alive while the database connects.
  server.listen(PORT, () => {
    console.log(`Local Event Hub API listening on port ${PORT}`);
  });
  const atlas = atlasUri();
  if (!atlas && process.env.NODE_ENV === 'production') {
    // On a hosting service there is no local MongoDB: fail fast instead of trying to download one.
    throw new Error('MONGODB_URI is missing or still contains a placeholder. Set it to your Atlas connection string in the host environment settings.');
  }
  let mode = describeUri(atlas || '');
  let uri = atlas;
  if (!uri) {
    uri = await detectLocalMongo();
    mode = 'MongoDB on this computer (localhost:27017)';
    if (!uri) {
      uri = await startLocalDb();
      mode = 'local database (backend/.local-db)';
    }
  }
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  console.log(`Connected to ${mode}`);
  await seedAdmin();
  await bootstrap();
  startWorkers();
  startBookingWorker();
  console.log(`Local Event Hub API ready on http://localhost:${PORT}`);
}

main().catch((err) => {
  console.error('Failed to connect to MongoDB:', err.message);
  process.exit(1);
});
