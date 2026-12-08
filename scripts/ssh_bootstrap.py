"""One-shot SSH bootstrap for the WalkIn Engine VPS (Ubuntu 22.04).

Usage:  python ssh_bootstrap.py
Prompts for the VPS root password ONCE (hidden, not stored), then:
  1. prints the effective sshd config + provider config.d files
  2. forces pubkey auth for root via an EARLY (00-*) config.d override
     (sshd first-match-wins; 00- beats the provider's 50-cloud-init.conf)
  3. ensures /root/.ssh perms + authorized_keys
  4. restarts sshd, re-tests a key-only login from this machine
Safe to re-run. Does NOT store the password anywhere.
"""
import getpass
import os
import sys
import paramiko

HOST = "89.251.29.95"
USER = "root"
PUB = os.path.expanduser("~/.ssh/walkin_vps_key.pub")
PRIV = os.path.expanduser("~/.ssh/walkin_vps_key")

OVERRIDE = "/etc/ssh/sshd_config.d/00-walkin-pubkey.conf"
OVERRIDE_CONTENT = (
    "# walkin-engine bootstrap: root key auth (wins over provider defaults)\n"
    "PubkeyAuthentication yes\n"
    "PermitRootLogin prohibit-password\n"
)


def run(client, cmd):
    _, out, _ = client.exec_command(cmd)
    return out.read().decode()


def main() -> int:
    with open(PUB) as f:
        pubkey = f.read().strip()
    password = getpass.getpass(f"Password for {USER}@{HOST} (not shown): ")

    c = paramiko.SSHClient()
    c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    try:
        c.connect(HOST, username=USER, password=password, timeout=30)
    except paramiko.AuthenticationException:
        print("PASSWORD AUTH FAILED — wrong password? (the one you set at reinstall)")
        return 1

    print("\n--- before: effective sshd config ---")
    print(run(c, "sshd -T 2>/dev/null | grep -iE 'pubkeyauthentication|permitrootlogin|authenticationmethods'"))
    print("\n--- provider config.d files ---")
    print(run(c, "ls -la /etc/ssh/sshd_config.d/ && grep -HniE 'permitrootlogin|pubkeyauth|authenticationmethods' /etc/ssh/sshd_config.d/* /etc/ssh/sshd_config 2>/dev/null | head -20"))

    print("\n--- applying override + key + perms, restarting sshd ---")
    sftp = c.open_sftp()
    with sftp.open(OVERRIDE, "w") as fh:
        fh.write(OVERRIDE_CONTENT)
    sftp.close()
    run(c, f"mkdir -p /root/.ssh && echo '{pubkey}' > /root/.ssh/authorized_keys && chmod 700 /root/.ssh && chmod 600 /root/.ssh/authorized_keys")
    print(run(c, "systemctl restart sshd 2>/dev/null || systemctl restart ssh; sleep 2; systemctl is-active sshd || systemctl is-active ssh"))

    c.close()

    print("\n--- after: effective sshd config ---")
    # Reconnect with password to read the new config (key may now also work).
    c2 = paramiko.SSHClient()
    c2.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    try:
        c2.connect(HOST, username=USER, password=password, timeout=30)
    except paramiko.AuthenticationException:
        print("(password no longer accepted — provider may have locked it out; continuing with key test)")
        c2 = None
    if c2:
        print(run(c2, "sshd -T 2>/dev/null | grep -iE 'pubkeyauthentication|permitrootlogin|authenticationmethods'"))
        c2.close()

    print("\n--- key-only login test ---")
    k = paramiko.SSHClient()
    k.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    try:
        key = paramiko.Ed25519Key.from_private_key_file(PRIV)
    except Exception as e:
        print(f"local private key load failed: {e}")
        return 1
    try:
        k.connect(HOST, username=USER, pkey=key, timeout=30, allow_agent=False, look_for_keys=False)
        print(run(k, "echo KEY_AUTH_OK; whoami; grep PRETTY /etc/os-release"))
        k.close()
        print("SUCCESS — key-only SSH works. Tell Claude Code: 'key lag gayi'.")
        return 0
    except paramiko.AuthenticationException:
        print("KEY STILL REJECTED. Grabbing sshd's own view of why:")
        diag = paramiko.SSHClient()
        diag.set_missing_host_key_policy(paramiko.AutoAddPolicy())
        try:
            diag.connect(HOST, username=USER, password=password, timeout=30)
            print(run(diag, "journalctl -u ssh -u sshd --since '5 min ago' 2>/dev/null | grep -iE 'auth|refused|publickey' | tail -10; tail -20 /var/log/auth.log 2>/dev/null"))
            diag.close()
        except Exception as e:
            print(f"(could not re-verify over password either: {e})")
        print("Paste that output back to Claude Code.")
        return 1


if __name__ == "__main__":
    sys.exit(main())
