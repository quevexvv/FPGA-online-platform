#!/bin/sh
set -eu

password=$(cat "${FPGA_DATABASE_PASSWORD_FILE:?Set FPGA_DATABASE_PASSWORD_FILE}")
case "$password" in
    ''|*[!0-9a-f]*) echo 'Invalid stack database password file' >&2; exit 1 ;;
esac
export DATABASE_URL="postgresql+psycopg://fpga:$password@${FPGA_DATABASE_HOST:?Set FPGA_DATABASE_HOST}:${FPGA_DATABASE_PORT:-5432}/fpga"
unset password
exec "$@"
