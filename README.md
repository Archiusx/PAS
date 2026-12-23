# PAS: two Vercel projects (set Root Directory to `generator` and `decoder`)
Both: UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN (same database)
generator only: HOST_KEY (long random string)
decoder only: TOTP_SECRET (run `node new-secret.js`; in Google Authenticator choose "Enter a setup key", Time based) and CLOUDINARY_URL, or CLOUDINARY_CLOUD_NAME + CLOUDINARY_API_KEY + CLOUDINARY_API_SECRET
