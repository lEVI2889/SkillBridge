const jwt = require('jsonwebtoken');

function getJwtSecret() {
  if (process.env.JWT_SECRET) {
    return process.env.JWT_SECRET;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET environment variable must be set in production.');
  }
  return 'skillbridge-local-dev-secret';
}

function isDevAuthEnabled() {
  if (String(process.env.ALLOW_DEMO_AUTH || '').trim().toLowerCase() === 'true') {
    return true;
  }
  if (process.env.NODE_ENV === 'production') {
    return false;
  }
  return process.env.ENABLE_DEV_AUTH === 'true' || process.env.NODE_ENV === 'test';
}

/**
 * Verifies Bearer JWT and attaches normalized user payload to req.user.
 * Integration contract: shared auth must populate req.user with { id, role, name, email }.
 */
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Authentication required. Provide a Bearer token.' });
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ message: 'Authentication required. Empty Bearer token.' });
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret());
    const userId = decoded.id || decoded._id || decoded.sub;
    if (!userId || !decoded.role) {
      return res.status(401).json({ message: 'Invalid token payload.' });
    }

    req.user = {
      id: String(userId),
      role: String(decoded.role),
      name: decoded.name || '',
      email: decoded.email || '',
    };
    return next();
  } catch (err) {
    return res.status(401).json({ message: 'Invalid or expired authentication token.' });
  }
}

/**
 * Enforces that req.user.role is one of the allowed roles.
 */
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ message: 'Authentication required.' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        message: `Forbidden: requires role ${allowedRoles.join(' or ')}.`,
      });
    }
    return next();
  };
}

/**
 * Optional auth middleware for public read endpoints that enrich responses
 * with user-specific state (e.g., hasUpvoted) when a valid Bearer token is provided.
 */
function optionalAuth(req, res, next) {
  const header = req.headers.authorization || '';
  if (!header) {
    req.user = null;
    return next();
  }
  if (!header.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Invalid authorization header format.' });
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    req.user = null;
    return next();
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret());
    const userId = decoded.id || decoded._id || decoded.sub;
    if (!userId || !decoded.role) {
      return res.status(401).json({ message: 'Invalid token payload.' });
    }
    req.user = {
      id: String(userId),
      role: String(decoded.role),
      name: decoded.name || '',
      email: decoded.email || '',
    };
    return next();
  } catch {
    return res.status(401).json({ message: 'Invalid or expired authentication token.' });
  }
}

module.exports = {
  getJwtSecret,
  isDevAuthEnabled,
  requireAuth,
  optionalAuth,
  requireRole,
};
