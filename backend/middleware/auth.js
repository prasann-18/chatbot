const jwt = require('jsonwebtoken');

// Verify the signed session cookie before allowing access to a private route.
function requireAuth(req, res, next) {
  const token = req.cookies && req.cookies.token;

  if (!token) {
    return res.status(401).json({
      success: false,
      error: { message: 'Please log in to continue.' }
    });
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    req.userId = payload.userId;
    return next();
  } catch (error) {
    return res.status(401).json({
      success: false,
      error: { message: 'Your session has expired. Please log in again.' }
    });
  }
}

module.exports = requireAuth;
