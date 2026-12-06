export function isProductionEnv() {
  return process.env.NODE_ENV === 'production';
}

export function getPublicErrorMessage(publicMessage, err) {
  const safeBase = publicMessage || 'An unexpected server error occurred.';
  if (isProductionEnv()) {
    return safeBase;
  }
  const detail = err && typeof err.message === 'string' && err.message.trim() ? err.message.trim() : '';
  if (!detail) return safeBase;
  return safeBase.endsWith('.') ? `${safeBase.slice(0, -1)}: ${detail}` : `${safeBase}: ${detail}`;
}

export function sendServerError(res, context, err, publicMessage = 'Internal server error.') {
  console.error(`[${context}]`, err?.stack || err?.message || err);
  if (res.headersSent) {
    return;
  }
  return res.status(500).json({
    error: getPublicErrorMessage(publicMessage, err)
  });
}
