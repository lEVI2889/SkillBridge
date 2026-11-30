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

module.exports = {
  getJwtSecret,
  isDevAuthEnabled,
  requireAuth,
  requireRole,
};
