#!/usr/bin/env bash
set -euo pipefail
umask 077

repo=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)
backend=$repo/src/backend
state=$(realpath -m -- "${FPGA_STACK_DIR:-${XDG_STATE_HOME:-$HOME/.local/state}/fpga-platform}")
stack_id=$(printf '%s' "$state" | sha256sum | cut -c1-12)
project=fpga-platform-$stack_id
unit=$project-worker.service
password_file=$state/postgres-password
FPGA_STACK_UID=$(id -u)
FPGA_STACK_GID=$(id -g)
export FPGA_STACK_DIR=$state FPGA_STACK_PROJECT=$project FPGA_STACK_UID FPGA_STACK_GID
compose=(docker compose --env-file /dev/null --project-name "$project" --file "$repo/compose.yaml")

usage() {
    cat <<'HELP'
Usage:
  bash deploy/stack.sh up [--with-fpga]
  bash deploy/stack.sh status
  bash deploy/stack.sh logs [service ...]
  bash deploy/stack.sh logs worker
  bash deploy/stack.sh grant-admin <account-email> [--revoke]
  bash deploy/stack.sh seed-demo [--light-show]
  bash deploy/stack.sh down
  bash deploy/stack.sh reset

With --with-fpga, set FPGA_RUN_CONFIG and use seed-demo or set FPGA_BINDINGS.
Optional settings: FPGA_STACK_DIR, FPGA_WEB_PORT, FPGA_ADMIN_PORT, FPGA_DB_PORT.
HELP
}

fail() { printf '%s\n' "$*" >&2; exit 1; }

lock_state() {
    mkdir -p -- "$state"
    exec {state_lock}> "$state/.stack.lock"
    flock "$state_lock"
}

stop_worker() {
    local worker_state
    worker_state=$(systemctl --user is-active "$unit" 2>/dev/null) || :
    case "$worker_state" in
        active|activating|reloading|deactivating) systemctl --user stop "$unit" ;;
    esac
}

prepare_worker() {
    local bindings_file=${FPGA_BINDINGS:-$state/demo-bindings.json}
    [[ -r $bindings_file ]] || fail 'Run seed-demo or set FPGA_BINDINGS to a readable file.'
    bindings=$(realpath -e -- "$bindings_file")
    stand_config=$(realpath -e -- "${FPGA_RUN_CONFIG:?Set FPGA_RUN_CONFIG for the host worker}")
    [[ -f $bindings && -r $bindings && -f $stand_config && -r $stand_config ]] ||
        fail 'The bindings and stand configuration must be readable files.'
    systemctl --user show-environment >/dev/null ||
        fail 'The FPGA worker needs a reachable systemd user manager.'
    make -C "$repo/src/fpga" all

    worker_python=${FPGA_WORKER_PYTHON:-$state/worker-venv/bin/python}
    if [[ -z ${FPGA_WORKER_PYTHON:-} ]]; then
        local dependencies installed=$state/worker-venv/project.sha256
        dependencies=$(sha256sum < "$backend/pyproject.toml")
        [[ -x $worker_python ]] || python3 -m venv "$state/worker-venv"
        if [[ ! -f $installed || $(<"$installed") != "$dependencies" ]]; then
            "$worker_python" -m pip install "$backend"
            printf '%s\n' "$dependencies" > "$installed"
        fi
    fi
    [[ $worker_python == /* && -x $worker_python ]] ||
        fail 'FPGA_WORKER_PYTHON must be an absolute path to the backend Python environment.'
    mkdir -p -- "$state/jobs/incoming"
}

start_worker() {
    systemctl --user is-active --quiet "$unit" && return 0
    local -a service_options=(
        --user --collect --no-ask-password --expand-environment=no
        --unit="$unit" --service-type=notify --working-directory="$backend"
        --property=TimeoutStartSec=30s
        --property=Restart=on-failure --property=RestartSec=3s
        --setenv=APP_ENV=production --setenv=FPGA_DATABASE_HOST=127.0.0.1
        --setenv="FPGA_DATABASE_PORT=${FPGA_DB_PORT:-55432}"
        --setenv="FPGA_DATABASE_PASSWORD_FILE=$password_file"
        --setenv="PUBLISHED_TESTS_DIR=$state/catalog"
    )
    local -a command=(
        /bin/sh "$backend/docker/with-database.sh"
        "$worker_python" -m app.integrations.fpga.worker
        --bindings "$bindings" --jobs-root "$state/jobs"
        --dispatcher "$repo/src/fpga/bin/fpga-dispatch" --run-config "$stand_config"
    )
    systemd-run "${service_options[@]}" -- "${command[@]}"
}

seed_demo() (
    lock_state
    local output=$state/demo-bindings.json temporary
    if [[ ${1:-} == --light-show ]]; then
        output=$state/light-show-bindings.json
    fi
    temporary=$(mktemp -- "$state/.demo-bindings.XXXXXXXX")
    trap 'rm -f -- "$temporary"' EXIT
    "${compose[@]}" exec -T api /bin/sh /usr/local/bin/with-database python -m app.modules.bookings.demo --labs-only "$@" > "$temporary"
    if [[ -e $output || -L $output ]]; then
        if [[ ! -f $output || -L $output ]] || ! cmp -s -- "$temporary" "$output"; then
            fail "Existing $output differs. Choose explicit FPGA_BINDINGS for the operator configuration."
        fi
    else
        mv -T -- "$temporary" "$output"
    fi
    if [[ ${1:-} == --light-show ]]; then
        printf 'Light show ready. Keep GPIO disconnected. Start the worker with FPGA_BINDINGS=%q\n' "$output"
    else
        printf 'Demo laboratories are ready. Start with «Передача входного слова».\n'
    fi
)

reset_stack() {
    local queue_lock queue_fd active activity
    lock_state
    [[ ! -L $state/catalog && ! -L $state/jobs ]] ||
        fail 'Refusing to reset a stack with linked data directories.'
    if [[ -d $state/jobs ]]; then
        queue_lock=$state/jobs/.backend-queue.lock
        [[ ! -L $queue_lock && ( ! -e $queue_lock || -f $queue_lock ) ]] ||
            fail 'Could not verify that the FPGA worker is idle.'
        # Keep the worker from claiming or dispatching a job between the check and stop.
        exec {queue_fd}>> "$queue_lock"
        flock -n "$queue_fd" || fail 'The FPGA worker is processing the queue. Try again shortly.'
        active=$(systemctl --user list-units 'fpga-run-*.service' --state=active,activating,deactivating,reloading --no-legend --plain) ||
            fail 'Could not verify that FPGA jobs have stopped.'
        [[ -z $active ]] || fail 'Wait for FPGA jobs to finish before resetting the stack.'
        for activity in "$state"/jobs/runs/*/control/activity.lock; do
            [[ -e $activity || -L $activity ]] || continue
            if [[ ! -f $activity || -L $activity ]] || ! flock -n -- "$activity" true; then
                fail 'Could not verify that FPGA jobs have stopped.'
            fi
        done
    fi
    [[ -f $password_file && ! -L $password_file && -s $password_file ]] ||
        fail 'Refusing to reset a stack with a missing or invalid database password file.'
    stop_worker

    "${compose[@]}" down --volumes
    # Registered job inputs are read-only after submission.
    if [[ -d $state/jobs ]]; then
        find -P "$state/jobs" -xdev -type d -exec chmod u+w -- {} +
    fi
    rm -rf --one-file-system -- "$state/jobs" "$state/catalog"
    rm -f -- "$state/demo-bindings.json" "$state/light-show-bindings.json" "$password_file"
    printf 'Stack data reset. Run up to create a fresh database.\n'
}

case "${1:---help}" in
    up)
        [[ $# == 1 || ( $# == 2 && $2 == --with-fpga ) ]] || fail 'Expected up [--with-fpga].'
        (( EUID != 0 )) || fail 'Run the stack as the operator account, without sudo.'
        lock_state
        if [[ $# == 2 ]]; then prepare_worker; fi
        stop_worker
        if [[ ! -e $password_file && ! -L $password_file ]]; then
            temporary=$(mktemp -- "$state/.postgres-password.XXXXXXXX")
            openssl rand -hex 32 > "$temporary"
            mv -T -- "$temporary" "$password_file"
        fi
        [[ -f $password_file && ! -L $password_file && -s $password_file ]] ||
            fail 'The stack database password file is missing or invalid.'
        mkdir -p -- "$state/catalog"
        "${compose[@]}" up --build --wait --wait-timeout 120
        if [[ $# == 2 ]]; then start_worker; fi
        printf 'Web: http://127.0.0.1:%s/\n' "${FPGA_WEB_PORT:-5173}"
        printf 'Admin: http://127.0.0.1:%s/admin/\n' "${FPGA_ADMIN_PORT:-8001}"
        ;;
    down)
        [[ $# == 1 ]] || fail 'Expected down.'
        lock_state
        stop_worker
        "${compose[@]}" down
        ;;
    reset)
        [[ $# == 1 ]] || fail 'Expected reset.'
        reset_stack
        ;;
    status)
        [[ $# == 1 ]] || fail 'Expected status.'
        "${compose[@]}" ps -a
        worker_state=$(systemctl --user is-active "$unit" 2>/dev/null) || :
        printf 'FPGA worker: %s\n' "${worker_state:-unavailable}"
        ;;
    logs)
        shift
        if [[ $# == 1 && $1 == worker ]]; then
            journalctl --user -u "$unit" --follow
        else
            "${compose[@]}" logs --follow "$@"
        fi
        ;;
    grant-admin)
        [[ $# == 2 || ( $# == 3 && $3 == --revoke ) ]] ||
            fail 'Expected grant-admin <account-email> [--revoke].'
        shift
        "${compose[@]}" exec -T api /bin/sh /usr/local/bin/with-database python -m app.modules.admin.grant "$@"
        ;;
    seed-demo)
        [[ $# == 1 || ( $# == 2 && $2 == --light-show ) ]] || fail 'Expected seed-demo [--light-show].'
        shift
        seed_demo "$@"
        ;;
    --help|-h) usage ;;
    *) usage >&2; exit 2 ;;
esac
