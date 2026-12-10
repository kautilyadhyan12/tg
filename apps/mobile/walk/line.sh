#!/usr/bin/env bash
# THE LINE (ROADMAP Stage 5 41b-i). Asked for by hand (the iPhone workflow, what: line), it lets the terminal on the laptop
# drive one pretend iPhone itself over SSH, looking at each screen before it presses, instead of sending a whole walk
# blind and reading it 40 minutes later.
#
# The door is an SSH server of the runner's own user that listens on this Mac alone and lets in the one public key it was
# handed, never a password. Pinggy's free relay carries the connection to it; it is encrypted from the laptop to this Mac,
# and the laptop checks this Mac's own key (published in line.txt, which the relay cannot change), so the relay can neither
# read it nor pose as this Mac. The laptop's half of the key is made for one line and deleted when that line is closed:
# whoever held it while a line was open would be this Mac's runner. What the walk's own server knows stays on this Mac,
# which GitHub wipes when the job ends.
#
#   line.sh door   the SSH server, and the walk's settings for the laptop's commands (~/walk.env, for this user alone)
#   line.sh open   a relay address for 60 minutes (Pinggy's free limit), written to $RUNNER_TEMP/line/line.txt
#   line.sh hold   held until the laptop touches ~/line-done, the relay drops, or 58 minutes pass
set -euo pipefail

door="$RUNNER_TEMP/door"
line="$RUNNER_TEMP/line"

case "${1:-}" in
  door)
    if ! [[ "${LINE_KEY:-}" =~ ^ssh-ed25519\ [A-Za-z0-9+/]+=*(\ [A-Za-z0-9@._-]+)?$ ]]; then
      echo "A line needs one ssh-ed25519 public key."
      exit 1
    fi
    mkdir -p "$door"
    chmod 700 "$door"
    printf '%s\n' "$LINE_KEY" > "$door/authorized_keys"
    ssh-keygen -q -t ed25519 -N "" -f "$door/host_key"
    cat > "$door/sshd_config" << EOF
Port 2222
ListenAddress 127.0.0.1
HostKey $door/host_key
AuthorizedKeysFile $door/authorized_keys
PidFile $door/sshd.pid
AllowUsers $(whoami)
PubkeyAuthentication yes
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
UsePAM no
StrictModes no
EOF
    /usr/sbin/sshd -t -f "$door/sshd_config"
    /usr/sbin/sshd -f "$door/sshd_config" -E "$door/sshd.log"
    # The laptop's commands start in a plain shell: what they need, for this user alone and never in a kept folder.
    umask 077
    {
      for name in GITHUB_WORKSPACE DEVICE APP_ID EXECUTABLE PICS WALK_EMAIL WALK_CODE DATABASE_URL JWT_SECRET WEB_ORIGIN PORT \
        MAESTRO_DRIVER_STARTUP_TIMEOUT PATH; do
        printf 'export %s=%q\n' "$name" "${!name}"
      done
      echo 'cd "$GITHUB_WORKSPACE"'
    } > "$HOME/walk.env"
    echo "The door is open on this Mac alone, for the key ending ${LINE_KEY: -12}."
    ;;

  open)
    mkdir -p "$line"
    relay="$RUNNER_TEMP/relay.out"
    : > "$relay"
    nohup ssh -p 443 -T -o StrictHostKeyChecking=accept-new -o ServerAliveInterval=30 -o ExitOnForwardFailure=yes \
      -R0:localhost:2222 tcp@free.pinggy.io > "$relay" 2>&1 < /dev/null &
    echo $! > "$RUNNER_TEMP/relay.pid"
    address=""
    for _ in $(seq 1 30); do
      address=$(grep -oE 'tcp://[A-Za-z0-9.-]+:[0-9]+' "$relay" | head -1 || true)
      if [ -n "$address" ]; then break; fi
      sleep 2
    done
    if [ -z "$address" ]; then
      echo "Pinggy gave no address in 60 s. What it said:"
      tail -20 "$relay"
      exit 1
    fi
    {
      echo "address $address"
      echo "host $(cut -d' ' -f1-2 "$door/host_key.pub")"
      echo "opened $(date -u +%Y-%m-%dT%H:%M:%SZ)"
    } > "$line/line.txt"
    cat "$line/line.txt"
    ;;

  hold)
    started=$(date +%s)
    relay=$(cat "$RUNNER_TEMP/relay.pid")
    while [ ! -f "$HOME/line-done" ] && kill -0 "$relay" 2> /dev/null && [ $(($(date +%s) - started)) -lt 3480 ]; do
      sleep 10
    done
    kill "$relay" 2> /dev/null || true
    if [ -f "$HOME/line-done" ]; then
      echo "LINE_DONE=true" >> "$GITHUB_ENV"
      echo "The laptop closed the line after $((($(date +%s) - started) / 60)) minutes."
    else
      echo "The relay's address ran out after $((($(date +%s) - started) / 60)) minutes."
      tail -5 "$RUNNER_TEMP/relay.out" || true
    fi
    ;;

  *)
    echo "line.sh door | open | hold"
    exit 1
    ;;
esac
