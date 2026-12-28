# PAS: two Vercel projects (set Root Directory to `generator` and `decoder`)
Both: UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN (same database)
generator AND decoder: HOST_KEY (same long random string; decoder uses it for host key + Authenticator sign in)
decoder only: TOTP_SECRET (run `node new-secret.js`; in Google Authenticator choose "Enter a setup key", Time based)

File storage is Supabase (decoder only): set `SUPABASE_SECRET_KEY` (Supabase > Project Settings > API Keys > Secret keys).
Optional: `SUPABASE_URL` and `SUPABASE_BUCKET` (default `storage_bucket`). Keep the bucket private; no policies are needed.

Optional AI in Asset Studio: set `GROQ_API_KEY` (decoder).
Keep the old `CLOUDINARY_*` variables until each old file has been opened once; opening copies it to Supabase.

Google Classroom (generator only): set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `AUTH_SECRET`; redirect URI `https://<domain>/api/auth/callback/google`.

Classroom also runs inside the decoder desktop: add the three Google variables to the decoder project and its own redirect URI.

Unlock without scanning (generator): set `ALLOWED_EMAILS` (comma separated) and `DECODER_URL`.
