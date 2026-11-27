const jwt = require('jsonwebtoken');
const User = require('../models/User');

const SECRET = () => process.env.JWT_SECRET || 'dev_secret';

function readToken(req) {
  const header = req.headers.authorization || '';
  return header.startsWith('Bearer ') ? header.slice(7) : null;
}

function requireAuth(req, res, next) {
  const token = readToken(req);
  if (!token) return res.status(401).json({ message: 'No token provided' });
  try {
    req.user = jwt.verify(token, SECRET()); // { id, name, email, role }
    next();
  } catch {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }
}

// Sets req.user when a valid token is sent, but never rejects the request
function optionalAuth(req, _res, next) {
  const token = readToken(req);
  if (token) {
    try {
      req.user = jwt.verify(token, SECRET());
    } catch {
      /* treat as anonymous */
    }
  }
  next();
}

// Use after requireAuth. The role is read from the database (not the token) so a
// promoted, demoted or blocked account takes effect immediately.
function requireRole(...roles) {
  return async (req, res, next) => {
    try {
      const user = await User.findById(req.user.id).select('role blocked name');
      if (!user || user.blocked || !roles.includes(user.role)) {
        return res.status(403).json({ message: 'You do not have permission to do this' });
      }
      req.dbRole = user.role;
      next();
    } catch (err) {
      console.error('Role check error:', err);
      res.status(500).json({ message: 'Could not verify access' });
    }
  };
}

const requireAdmin = requireRole('admin');
const requireStaff = requireRole('admin', 'organizer');

module.exports = requireAuth;
module.exports.requireAuth = requireAuth;
module.exports.optionalAuth = optionalAuth;
module.exports.requireRole = requireRole;
module.exports.requireAdmin = requireAdmin;
module.exports.requireStaff = requireStaff;
