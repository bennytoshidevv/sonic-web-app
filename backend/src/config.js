// All settings come from environment variables (see .env.example).
// Missing required values stop the server at startup instead of failing later.

function required(name) {
  const value = process.env[name]
  if (!value) throw new Error(`Missing environment variable ${name} (see backend/.env.example)`)
  return value
}

export const config = {
  port: Number(process.env.PORT || 4000),
  databaseUrl: required('DATABASE_URL'),
  jwtSecret: required('JWT_SECRET'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  // The frontend address allowed to call the API (Vite dev server by default).
  // Forgiving: spaces and a / at the end are removed (the browser sends the address without them).
  corsOrigin: (process.env.CORS_ORIGIN || 'http://localhost:5173').split(',').map((o) => o.trim().replace(/\/+$/, '')),
  // The customer's browser returns here after paying (the first CORS address unless set).
  frontendUrl: process.env.FRONTEND_URL || (process.env.CORS_ORIGIN || 'http://localhost:5173').split(',')[0],
  // "Continue with Google" (optional): the OAuth client id from Google Cloud Console (not a secret). Without it the
  // Google buttons are hidden (frontend VITE_GOOGLE_CLIENT_ID) and /auth/google answers 409 google_unavailable.
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  // PayMongo (optional): without these, online payment is off and COD works as usual.
  paymongoSecretKey: process.env.PAYMONGO_SECRET_KEY || '',
  paymongoWebhookSecret: process.env.PAYMONGO_WEBHOOK_SECRET || '',
  paymongoApiUrl: 'https://api.paymongo.com', // the tests point this at a fake server
  // The online methods customers may choose once the keys are set (our names: gcash, qr_ph, maya, card).
  // Each must also be switched on in the PayMongo dashboard. Not set = GCash and QR Ph (decision Dec 14, 2026).
  onlinePaymentMethods: (process.env.ONLINE_PAYMENT_METHODS ?? 'gcash,qr_ph').split(',').map((m) => m.trim()).filter(Boolean),
  // Photo uploads: 'local' saves to backend/uploads (development),
  // 'gcs' saves to a Google Cloud Storage bucket (production),
  // 'supabase' saves to a Supabase Storage bucket (the team's shared setup until Google Cloud).
  uploadDriver: process.env.UPLOAD_DRIVER || 'local',
  gcsBucket: process.env.GCS_BUCKET || '',
  supabaseUrl: (process.env.SUPABASE_URL || '').replace(/\/$/, ''),
  supabaseSecretKey: process.env.SUPABASE_SECRET_KEY || '',
  supabaseBucket: process.env.SUPABASE_BUCKET || 'photos',
  publicUrl: process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 4000}`,
}
