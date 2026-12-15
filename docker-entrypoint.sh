#!/bin/sh
set -e
# Apply pending database migrations before the app starts.
npx prisma migrate deploy
exec "$@"
